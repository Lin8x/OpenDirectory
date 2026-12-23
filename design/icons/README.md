# Icons

App icon concepts for OpenDirectory in a macOS Big Sur style: one front-facing object with depth on a shared rounded square. The maintainer picks one in the [Admin Center mockup](../../mockups/admin-center/) (App icon concepts) before any app changes its icon. Until then the apps keep the icon in [docs/brand](../../docs/brand/).

`concepts/NN-name.svg` are the sources. Each has a 1024 px canvas, the same 824 px shape, and these layers:

| Layer | Used for |
|---|---|
| `background` | The rounded square, its gradient and top light |
| `object` | The detailed drawing |
| `small` | A simpler drawing for 32 px and below |
| `mono` | One color, for the minimal version, themed Android icons, tinted iOS icons, trays and Linux symbolic icons |

`small` and `mono` are hidden in the file; show them in an SVG editor to edit them. A gradient can carry `data-light`, `data-dark` and `data-color` with two colors each, which replace its own in those versions of the icon. Keep the `<!-- layer:… -->` comments, because the build reads the layers between them.

After editing, run `./scripts/icons.sh`. It writes `mockups/admin-center/icons.js`. Exports for each platform are added once an icon is picked.
