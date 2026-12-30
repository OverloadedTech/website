---
title: New look, DOOM, and a way to fall out of the screen
date: 2026-12-28
summary: The site looks different, DOOM runs on it directly, there's a trading app with fake money and real prices, and a command that drops you out of the page.
---
I changed a lot of things on this site in the last two days, so here's what's new.

## The look

The site was almost black with a bit of yellow. It's supposed to be a kiosk, so now it has the greys of a ticket machine. The font is [B612](https://b612-font.com), which was made for the screens in Airbus cockpits. The menu and the windows have the same yellow tab, so the page you're on and the window you're using are marked the same way. Yellow is only for that and for the duck.

There used to be a few different drawings of the duck. Now there's one, it's 16 by 16 pixels, and most of what's drawn on here is made of pixels too.

## DOOM

DOOM was already on the desktop, but it was a frame with a page of the Internet Archive in it. Now it runs from this site: it's the original shareware episode, with the engine compiled to WebAssembly, and all of it together is about 5 MB. WASD works, and so do saved games until you reload. On a phone you get buttons for it.

## singularity

Open the terminal and type `singularity`, or use its icon on the desktop. It's nicer on a big screen, with sound and a few windows open.

I'd rather not spoil it, but this is how it works. A web page isn't allowed to take a screenshot of itself, so it makes a copy of itself inside an SVG image, with the fonts and everything, and draws that. From there it's a normal 3D scene, and the text you see at the bottom is whatever was on the page when you started it. There's no video and no 3D library, and the sound is made while it plays.

On a slow computer it gets less sharp so it can keep up. Once it starts you can't get out, but it's over in 14 seconds.

## The Bloombread Terminal

There's a new icon on the desktop. It's a joke version of the Bloomberg Terminal: black, orange, and you type everything. You get 10,000 bread to trade with, and a chart and the news next to it.

The bread is fake but the prices are live. They come from [Kraken](https://www.kraken.com/prices/xstocks), which sells tokenized stocks, so what you see is close to the real price and not exactly the same. The headlines are from [GDELT](https://www.gdeltproject.org). Your browser asks both of them directly, I don't have a server for it. None of it is financial advice.

## Some days are different

The site does something on 24, 25 and 31 December and on 1 January, by your own clock. Two of those are over for this year, but if you're around at midnight on the 31st, keep it open.

The terminal also has a `date` command, to see the other days without waiting for them.

## The source

The [source](https://github.com/OverloadedTech/website) is public as always, but it spoils a few things. If you find a bug, [tell me](/contact/).
