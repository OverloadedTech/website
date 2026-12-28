---
title: New look, DOOM, and a way to fall out of the screen
date: 2026-12-28
summary: The site looks different, there's a trading app with fake money and real prices, and a command that drops you out of the page. Also, come back on 31 December.
---
I spent the days after Christmas on this site instead of on something useful. A lot of it is new, so here's the list.

## The look

The old one was almost black with a bit of yellow, and that's what every site made with AI looks like right now. I didn't want AI slop with my name on it.

The site is supposed to be a kiosk, so now it has the greys of a ticket machine. The font is [B612](https://b612-font.com), which was made for the screens in Airbus cockpits. The menu and the windows have the same yellow tab, so the page you're on and the window you're using are marked the same way. Yellow is only for that and for the duck.

There used to be a different drawing of the duck in every corner of the site. Now there's one, it's 16 by 16 pixels, and everything else that's drawn on here is made of pixels too.

## DOOM

DOOM was already on the desktop, but it was a frame with a page of the Internet Archive in it. Now it runs from this site: it's the original shareware episode, with the engine compiled to WebAssembly, and all of it together is about 5 MB. WASD works, and so do saved games until you reload. On a phone you get buttons for it.

## singularity

Open the terminal and type `singularity`, or use its icon on the desktop. Do it on a big screen, with sound, and leave some windows open.

I won't describe it, but this is how it works. A web page isn't allowed to take a screenshot of itself, so it makes a copy of itself inside an SVG image, with the fonts and everything, and draws that. From there it's a normal 3D scene, and the text you see at the bottom is whatever was on the page when you started it. There's no video and no 3D library, and the sound is made while it plays.

On a slow computer it gets less sharp so it can keep up. `esc` gets you out.

## The Bloombread Terminal

There's a new icon on the desktop. If you've seen a Bloomberg Terminal you'll know what it's about: black, orange, and you type everything. You get 10,000 bread to trade with, and a chart and the news next to it.

The bread is fake but the prices are live. They come from [Kraken](https://www.kraken.com/prices/xstocks), which sells tokenized stocks, so what you see is close to the real price and not exactly the same. The headlines are from [GDELT](https://www.gdeltproject.org). Your browser asks both of them directly, I don't have a server for it. And of course none of it is financial advice.

## Some days are different

The site does something on 24, 25 and 31 December and on 1 January, by your own clock. Two of those are already gone for this year. If you have nothing better to do at midnight on the 31st, keep it open.

If you can't wait until next Christmas, the terminal has a `date` command.

## Who did it

I didn't write most of this by hand. I told Claude what I wanted, looked at what came back, and sent it back whenever it felt like slop, which was often. If you find a bug, [tell me](/contact/).

The [source](https://github.com/OverloadedTech/website) is public as always. Read it after you've played with it, it spoils everything.
