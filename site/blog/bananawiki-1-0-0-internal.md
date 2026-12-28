---
title: BananaWiki 1.0.0 (internal)
date: 2026-06-04
summary: The first version I'd call 1.0.0. It's internal only for now, but everything works.
---
BananaWiki is at 1.0.0 as of today. It's an internal release, so there's no sign up and no public instance yet, but after four months everything works at the same time.

If you don't know it, BananaWiki is a Flask platform where you make your own wiki. It has Markdown pages, private or public spaces, users with roles, and plugins for things like mind maps, Kanban boards, canvas and chat.

## Where it stands

32 plugins, 6 role levels, 3 editor modes and 4 export formats.

Everything except the wiki itself is a plugin, even the built-in stuff, so the core stays small and I can remove what I don't like.

Page render time over the 1.0.0 cycle, measured by me on one machine (so take it with a grain of salt): about 420 ms in February, 310 in March, 260 in April, 180 in May and 95 now. Caching helped a bit, but most of it came from deleting three abstraction layers I didn't need.

## What's missing

- it only runs internally, for the Officina
- it's not open source yet
- if you try to break it, you probably can

The next step is putting it online for other people.

<p class="small">Update, September 2026: it is open source now. <a href="/blog/banana-suite-open-source/">Here's the post.</a></p>
