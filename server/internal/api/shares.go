package api

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/jai-kaushikk/creditcard-vault/server/internal/rules"
	"github.com/jai-kaushikk/creditcard-vault/server/internal/store"
)

// shareJSON is a share as both phones see it. The card itself is never here.
type shareJSON struct {
	ID         string  `json:"id"`
	OwnerID    string  `json:"ownerId"`
	FriendID   string  `json:"friendId"`
	CardRef    string  `json:"cardRef"`
	LimitMinor *int64  `json:"limitMinor"`
	ExpiresAt  *string `json:"expiresAt"`
	CreatedAt  string  `json:"createdAt"`
	RevokedAt  *string `json:"revokedAt"`
	Active     bool    `json:"active"`
}

func (s *server) shareOut(sh store.Share) shareJSON {
	return shareJSON{ID: sh.ID, OwnerID: sh.OwnerID, FriendID: sh.FriendID, CardRef: sh.CardRef, LimitMinor: sh.LimitMinor,
		ExpiresAt: sh.ExpiresAt, CreatedAt: sh.CreatedAt, RevokedAt: sh.RevokedAt, Active: s.shareActive(sh)}
}

func (s *server) shareActive(sh store.Share) bool {
	return sh.RevokedAt == nil && (sh.ExpiresAt == nil || rules.ParseISO(*sh.ExpiresAt).After(s.Now()))
}

// putShare starts or updates sharing one card with one friend: the terms are
// stored here and the sealed card, when sent, goes through the relay.
func (s *server) putShare(r *http.Request) (int, any, error) {
	var b struct {
		ID         *string      `json:"id"`
		FriendID   *string      `json:"friendId"`
		CardRef    *string      `json:"cardRef"`
		LimitMinor *json.Number `json:"limitMinor"`
		ExpiresAt  *string      `json:"expiresAt"`
		Payload    *sealedBody  `json:"payload"`
	}
	if err := decode(r, &b); err != nil {
		return 0, nil, err
	}
	if err := firstErr(id("id", b.ID), id("friendId", b.FriendID), id("cardRef", b.CardRef)); err != nil {
		return 0, nil, err
	}
	var limit *int64
	if b.LimitMinor != nil {
		n, err := amount(b.LimitMinor)
		if err != nil {
			return 0, nil, badRequest{"body/limitMinor must be a whole number of paise, or null for no limit"}
		}
		limit = &n
	}
	var expires *string
	if b.ExpiresAt != nil {
		t := rules.ParseISO(*b.ExpiresAt)
		if t.IsZero() || !t.After(s.Now()) {
			return 0, nil, badRequest{"body/expiresAt must be a future time, or null for no end date"}
		}
		iso := rules.ISO(t)
		expires = &iso
	}
	var payload *store.Sealed
	if b.Payload != nil {
		p, err := sealed(b.Payload)
		if err != nil {
			return 0, nil, err
		}
		payload = &p
	}
	me, friend := userID(r), *b.FriendID
	if friend == me {
		return 0, nil, rules.Fail(400, "That’s you.")
	}
	if err := s.requireFriend(r, me, friend, "share cards with"); err != nil {
		return 0, nil, err
	}
	prev, err := s.Store.ShareByID(r.Context(), *b.ID)
	if err != nil {
		return 0, nil, err
	}
	sh := store.Share{ID: *b.ID, OwnerID: me, FriendID: friend, CardRef: *b.CardRef, LimitMinor: limit, ExpiresAt: expires, CreatedAt: s.iso()}
	status := 201
	if prev != nil {
		if prev.OwnerID != me || prev.FriendID != friend || prev.CardRef != *b.CardRef {
			return 0, nil, rules.Fail(409, "That share id is taken.")
		}
		if prev.RevokedAt != nil {
			return 0, nil, rules.Fail(409, "That share was stopped. Share the card again to start a new one.")
		}
		sh.CreatedAt, status = prev.CreatedAt, 200
	}
	if err := s.Store.SaveShare(r.Context(), sh); err != nil {
		return 0, nil, err
	}
	if payload != nil {
		if _, err := s.Mailbox.Send(r.Context(), store.OutgoingMail{From: me, To: friend, Kind: "card_share", Payload: *payload}); err != nil {
			return 0, nil, err
		}
	}
	return status, s.shareOut(sh), nil
}

// stopShare ends a share. The owner stops sharing; the friend can also give the card back.
func (s *server) stopShare(r *http.Request) (int, any, error) {
	me := userID(r)
	sh, err := s.Store.ShareByID(r.Context(), r.PathValue("id"))
	if err != nil {
		return 0, nil, err
	}
	if sh == nil || (sh.OwnerID != me && sh.FriendID != me) {
		return 0, nil, rules.Fail(404, "No such share.")
	}
	if sh.RevokedAt == nil {
		at := s.iso()
		sh.RevokedAt = &at
		if err := s.Store.SaveShare(r.Context(), *sh); err != nil {
			return 0, nil, err
		}
	}
	return 200, s.shareOut(*sh), nil
}

func (s *server) listShares(r *http.Request) (int, any, error) {
	all, err := s.Store.SharesOf(r.Context(), userID(r))
	if err != nil {
		return 0, nil, err
	}
	out := make([]shareJSON, 0, len(all))
	for _, sh := range all {
		out = append(out, s.shareOut(sh))
	}
	return 200, map[string]any{"shares": out}, nil
}

// checkShare holds an OTP request to the terms of the card's share, when the
// owner's app registered one. (Shares from before the registry have none.)
func (s *server) checkShare(r *http.Request, owner *store.Account, borrower, cardRef string, amountMinor int64) error {
	sh, err := s.Store.LatestShare(r.Context(), owner.ID, borrower, cardRef)
	if err != nil || sh == nil {
		return err
	}
	who := "The owner"
	if owner.Name != nil {
		who, _, _ = strings.Cut(*owner.Name, " ")
	}
	switch {
	case sh.RevokedAt != nil:
		return rules.Fail(403, "%s stopped sharing this card with you.", who)
	case sh.ExpiresAt != nil && !rules.ParseISO(*sh.ExpiresAt).After(s.Now()):
		return rules.Fail(403, "Your access to this card has ended. Ask %s to share it again.", who)
	case sh.LimitMinor != nil && amountMinor > *sh.LimitMinor:
		return rules.Fail(400, "That’s over the limit %s set for this card.", who)
	}
	return nil
}
