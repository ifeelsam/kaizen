// Package catalog holds the reference data (exercises, program templates, foods) that ships inside the binary.
// The files in data/ are copies of the repo's /data folder made by server/gen.sh; a test fails if they go stale.
package catalog

import (
	"embed"
	"encoding/json"
	"sort"
	"strings"
)

//go:embed data/*.json
var files embed.FS

type Catalog struct {
	Version   string
	Exercises []map[string]any
	Foods     []map[string]any
	Templates map[string]any
	names     []string // lower-cased food names, parallel to Foods
}

// Load parses the embedded data. It panics on bad data: that is a build error, not a runtime condition.
func Load() *Catalog {
	read := func(name string, into any) {
		b, err := files.ReadFile("data/" + name)
		if err != nil {
			panic(err)
		}
		if err := json.Unmarshal(b, into); err != nil {
			panic("catalog " + name + ": " + err.Error())
		}
	}
	c := &Catalog{}
	var v struct {
		Catalog string `json:"catalog"`
	}
	read("version.json", &v)
	c.Version = v.Catalog
	read("exercises.json", &c.Exercises)
	read("foods.json", &c.Foods)
	read("templates.json", &c.Templates)
	for _, f := range c.Foods {
		name, _ := f["name"].(string)
		c.names = append(c.names, strings.ToLower(name))
	}
	return c
}

// SearchFoods returns foods whose name contains every word of q, best first: names that start with the query,
// then names with a word that starts with it, then the rest; shorter names before longer ones.
func (c *Catalog) SearchFoods(q string, limit int) []map[string]any {
	words := strings.Fields(strings.ToLower(q))
	out := []map[string]any{}
	if len(words) == 0 || limit < 1 {
		return out
	}
	type hit struct {
		i, rank int
	}
	var hits []hit
	full := strings.Join(words, " ")
nextFood:
	for i, name := range c.names {
		for _, w := range words {
			if !strings.Contains(name, w) {
				continue nextFood
			}
		}
		rank := 2
		switch {
		case strings.HasPrefix(name, full):
			rank = 0
		case hasWordPrefix(name, words[0]):
			rank = 1
		}
		hits = append(hits, hit{i, rank})
	}
	sort.SliceStable(hits, func(a, b int) bool {
		if hits[a].rank != hits[b].rank {
			return hits[a].rank < hits[b].rank
		}
		return len(c.names[hits[a].i]) < len(c.names[hits[b].i])
	})
	for _, h := range hits {
		if len(out) == limit {
			break
		}
		out = append(out, c.Foods[h.i])
	}
	return out
}

func hasWordPrefix(name, w string) bool {
	for _, part := range strings.FieldsFunc(name, func(r rune) bool { return r == ' ' || r == ',' || r == '(' || r == '-' || r == '/' }) {
		if strings.HasPrefix(part, w) {
			return true
		}
	}
	return false
}
