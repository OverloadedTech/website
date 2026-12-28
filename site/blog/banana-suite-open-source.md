---
title: BananaWiki, BananaChat and BananaVibe are open source
date: 2026-09-23
summary: Seven months after the first commit, all three are free software under the AGPL. It's the same code that runs the hosted version, and you can run it yourself.
---
As of today BananaWiki, BananaChat and BananaVibe are free software. The source is on GitHub in the [BananaSuite](https://github.com/BananaSuite) organization, licensed AGPL-3.0, and it's the same code that runs the hosted version.

## How it got here

BananaWiki started on 20 February, just me, because Canalescuola needed a wiki for the Officina Tecnologica project and I couldn't find one that worked for it. It stayed internal for months. The plugin system and multi-tenant hosting came in the spring, and in June I could work on it for two full weeks thanks to the FSL (the school-work program). Since then it has been maintained by me and Officina Tecnologica.

Until now the code was internal and only the hosted version ran it. From this release on, the internal version and the public one are the same code. The hosted service keeps running (sometimes it's open to the public, sometimes it isn't), and anyone who wants BananaWiki can run it on their own server instead: one command on a Linux box, or a desktop launcher on Windows, Linux and Apple silicon Macs.

## The other two

**BananaChat** started as BananaAI, because I wanted to self-host AI models instead of sending everything to someone else's servers. It was part of BananaWiki for a while, but you shouldn't need a wiki just to have a chat, so now it's its own small app.

**BananaVibe** (first called BananaAgent) is how I try features quickly and keep up with maintenance. A maintainer starts it from an issue, it works on its own branch, runs the checks and opens a draft pull request. Nothing gets merged until I've read it.

## What changed on the way out

The version from July had 33 plugins, the open source one has 19. Most of the 14 I removed were experiments or inside jokes, one only worked with a Telegram bot, and one was for beta tester perks that I never finished.

The old "free but non-commercial" rule is gone too. It's AGPL now: use it for whatever you like, commercial included. If you share it, or run a modified version for other people over a network, they get the source under the same license.

## Why each repo has one commit

Every repository starts with a single commit. BananaWiki alone really has a bit over three thousand, but a lot of them contain credentials and notes about our servers, and I don't trust myself to remove all of that without missing something. So the public repos start from a clean export. The NOTICE file in each one has the original start date and first commit.

Bug reports, pull requests and "this doesn't work on my machine" emails are all welcome.

[source on GitHub](https://github.com/BananaSuite) and [bananawiki.com](https://bananawiki.com)
