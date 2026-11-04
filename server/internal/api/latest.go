package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The newest Android build, from the repo's GitHub releases. The app checks it
// to offer updates and the web download page links to it. Cached so a crowd of
// phones doesn't run into GitHub's rate limit.

const releasesCache = 10 * time.Minute

type release struct {
	Build       int    `json:"build"`
	Version     string `json:"version"`
	Tag         string `json:"tag"`
	ApkURL      string `json:"apkUrl"`
	PageURL     string `json:"pageUrl"`
	PublishedAt string `json:"publishedAt"`
}

type releases struct {
	url    string
	client *http.Client
	now    func() time.Time

	mu      sync.Mutex
	cached  *release
	fetched time.Time
}

var tagRe = regexp.MustCompile(`^apk-(.+)-build(\d+)$`)

func (rs *releases) latest(ctx context.Context) (*release, error) {
	rs.mu.Lock()
	defer rs.mu.Unlock()
	if rs.cached != nil && rs.now().Sub(rs.fetched) < releasesCache {
		return rs.cached, nil
	}
	req, err := http.NewRequestWithContext(ctx, "GET", rs.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "cardvault-server")
	res, err := rs.client.Do(req)
	if err != nil {
		return rs.stale(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return rs.stale(fmt.Errorf("github releases: %s", res.Status))
	}
	var gh struct {
		TagName     string `json:"tag_name"`
		HTMLURL     string `json:"html_url"`
		PublishedAt string `json:"published_at"`
		Assets      []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(res.Body).Decode(&gh); err != nil {
		return rs.stale(err)
	}
	m := tagRe.FindStringSubmatch(gh.TagName)
	if m == nil {
		return rs.stale(fmt.Errorf("unexpected release tag %q", gh.TagName))
	}
	build, _ := strconv.Atoi(m[2])
	r := &release{Build: build, Version: m[1], Tag: gh.TagName, PageURL: gh.HTMLURL, PublishedAt: gh.PublishedAt}
	// Prefer the fixed-name copy, then any APK.
	for _, a := range gh.Assets {
		if a.Name == "CardVault.apk" {
			r.ApkURL = a.URL
		}
	}
	for _, a := range gh.Assets {
		if r.ApkURL == "" && strings.HasSuffix(a.Name, ".apk") {
			r.ApkURL = a.URL
		}
	}
	rs.cached, rs.fetched = r, rs.now()
	return r, nil
}

// stale serves the last good answer when GitHub is unreachable.
func (rs *releases) stale(err error) (*release, error) {
	if rs.cached != nil {
		return rs.cached, nil
	}
	return nil, err
}

func (s *server) latestApp(r *http.Request) (int, any, error) {
	if s.rel == nil {
		return 404, errBody("Not found"), nil
	}
	rel, err := s.rel.latest(r.Context())
	if err != nil {
		if s.Logger != nil {
			s.Logger.Warn("latest release unavailable", "err", err)
		}
		return 503, errBody("Couldn’t check for updates right now."), nil
	}
	return 200, rel, nil
}
