# ponder-web
Plays [Ponder](https://github.com/ACF-Team/Ponder) storyboards on a web page. The addons' own Lua runs on Lua 5.1 in WebAssembly, on top of a reimplementation of the parts of Garry's Mod it needs.

## Building
Needs Node 22, Git and an installed Garry's Mod, or its dedicated server.
```
npm install
npm run fetch
npm run pack -- acf.,improved_clipping.,precision_align.
```
`fetch` gets the addons and the stock Lua from GitHub. `pack` plays every storyboard of the given addons to see what it uses, stops if one has errors, then writes `dist/`, which is everything a site has to host. If Garry's Mod isn't in Steam's default folder, set `GAME` to its `garrysmod` folder. Repositories and branches are in `tools/config.mjs`.

`npm run posters` adds a still of each, drawn by Chrome. Set `CHROME` if it isn't found.

`npm run serve`, then http://127.0.0.1:8123/dist/embed.html?board=acf.tankbasics.weapons

## Using it
```html
<script type="module" src="ponder.js"></script>
<ponder-player board="acf.tankbasics.weapons"></ponder-player>
```
| Attribute | |
|---|---|
| `board` | The storyboard. Without it, Ponder's index |
| `addon` | Without `board`, starts at this addon's categories instead of the list of addons |
| `autoplay` | Loads with the page instead of waiting for a click |
| `loop` | Starts over a second after it ends |
| `no-ui` | No title. With `no-controls` only the scene is left |
| `no-controls` | No buttons or progress bar. Clicking the scene pauses |
| `back` | Ponder's back and minimize buttons, and the category lists behind them |

Any number can be on a page, one plays at a time. `posters/<board>.webp` is its still, if there is one.

In the wiki, `dist/` is hosted at `/ponder/` and `_includes/ponder.html` adds a player.
```
{% include ponder.html board="acf.tankbasics.weapons" loop=true no_controls=true %}
```
Where only frames are allowed, `embed.html` takes the same names: `embed.html?board=acf.tankbasics.weapons&loop&no-ui`

## On the wiki
`ponder.yml` builds this when ACF-3, Ponder or the player change, and every night. `jekyll.yml` puts the last good build on the site, and `docs/acf_tutorials.md` opens ACF's categories in one, `docs/all_tutorials.md` the list of addons.

To add an addon, put its repository in `tools/config.mjs` and its name in `ponder.yml`'s `pack` command.

To see it locally, copy `dist/` to `ponder/` and `dist/index.json` to `_data/ponders.json` in the wiki's folder, then run Jekyll.

## Layout
- `fonts/` Roboto, which the dedicated server doesn't have
- `engine/` the Garry's Mod API, in Lua
- `src/` the VM, renderer and file readers
- `tools/` fetching and packing
