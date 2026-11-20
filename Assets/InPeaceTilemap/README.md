# InPeace Chapel Tilemap starter

This is the first-prototype level for the Mass-experience simulation: a rectangular chapel with a nave, central aisle, pew blocks, sanctuary, wall collision, and camera-position markers. It supports the brief's first-person congregation-seat opening scene and the later first-/third-person interaction transitions.

This workspace did not contain a Unity project, so these are drop-in project files rather than an already-open scene. Copy the `Assets` folder into the existing game project and merge the listed package dependencies into that project's `Packages/manifest.json`.

## Create the level

1. Open the game project in Unity 6 or a compatible Unity version.
2. Let Package Manager resolve **2D Tilemap Extras** after merging the dependency from `Packages/manifest.json`.
3. In Unity, run **Tools > InPeace > Create Chapel Tilemap Level**.
4. Open `Assets/InPeaceTilemap/Scenes/ChapelPrototype.unity`.

The setup creates `ChapelTilePalette` as a rectangular palette with automatic sizing and a 1 × 1 cell grid. It also creates four RuleTile assets in `Assets/InPeaceTilemap/Tiles`:

- `ChurchFloor_RuleTile` — nave flooring
- `Sanctuary_RuleTile` — raised altar area
- `Pew_RuleTile` — seating blocks with grid collision
- `Wall_RuleTile` — room boundary with grid collision

## Add the art

No tile sprites were supplied, so each RuleTile intentionally has a connected-neighbour rule and a fallback rule, each with one empty sprite slot. Slice approved art into 1 × 1 sprites and assign the appropriate centre, edge, and corner sprites in each RuleTile's **Tiling Rules** inspector. Keep the fallback rule last.

The included layout uses one tile = one world unit. It has an 29 × 19 nave footprint; the centered aisle is three tiles wide and the sanctuary spans eleven tiles across at the top of the room.

The menu command never overwrites an existing `ChapelPrototype.unity`, protecting any edits made after the initial creation.
