package bundle

import (
	"strings"
	"testing"
)

func TestContentVersion(t *testing.T) {
	a := []FileEntry{{Path: "index.html", Hash: "h1"}, {Path: "app.js", Hash: "h2"}}
	reordered := []FileEntry{a[1], a[0]}
	changed := []FileEntry{{Path: "index.html", Hash: "h1"}, {Path: "app.js", Hash: "h3"}}

	v := ContentVersion(a)
	if !strings.HasPrefix(v, Version+"-") {
		t.Fatalf("version %q must start with %q", v, Version+"-")
	}
	if ContentVersion(reordered) != v {
		t.Fatal("version must not depend on file order")
	}
	if ContentVersion(changed) == v {
		t.Fatal("version must change when contents change")
	}
}
