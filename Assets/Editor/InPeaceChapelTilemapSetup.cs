using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Tilemaps;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Tilemaps;

namespace InPeace.Editor
{
    /// <summary>
    /// Creates the first-playable chapel layout described in the Mass simulation brief.
    /// The generated RuleTiles deliberately contain null sprite slots: replace them with
    /// the matching art variants once the art set has been approved and sliced.
    /// </summary>
    public static class InPeaceChapelTilemapSetup
    {
        private const string Root = "Assets/InPeaceTilemap";
        private const string TilesPath = Root + "/Tiles";
        private const string PalettePath = Root + "/Palettes";
        private const string ScenesPath = Root + "/Scenes";
        private const string ScenePath = ScenesPath + "/ChapelPrototype.unity";

        [MenuItem("Tools/InPeace/Create Chapel Tilemap Level")]
        public static void CreateChapelTilemapLevel()
        {
            EnsureProjectFolders();

            if (File.Exists(ScenePath))
            {
                EditorUtility.DisplayDialog(
                    "Chapel level already exists",
                    "ChapelPrototype.unity already exists. It was left unchanged so existing level work is safe.",
                    "OK");
                EditorGUIUtility.PingObject(AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath));
                return;
            }

            CreatePaletteIfMissing();

            RuleTile floor = GetOrCreateRuleTile("ChurchFloor", Tile.ColliderType.None);
            RuleTile sanctuary = GetOrCreateRuleTile("Sanctuary", Tile.ColliderType.None);
            RuleTile pew = GetOrCreateRuleTile("Pew", Tile.ColliderType.Grid);
            RuleTile wall = GetOrCreateRuleTile("Wall", Tile.ColliderType.Grid);

            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject levelRoot = new GameObject("ChapelTilemapLevel");
            GameObject gridObject = new GameObject("Grid", typeof(Grid));
            gridObject.transform.SetParent(levelRoot.transform);
            gridObject.GetComponent<Grid>().cellSize = new Vector3(1f, 1f, 0f);

            Tilemap floorMap = CreateTilemap(gridObject.transform, "Floor", 0, false);
            Tilemap sanctuaryMap = CreateTilemap(gridObject.transform, "Sanctuary", 1, false);
            Tilemap furnishingsMap = CreateTilemap(gridObject.transform, "Furnishings", 2, true);
            Tilemap collisionMap = CreateTilemap(gridObject.transform, "Collision", -1, true);
            collisionMap.gameObject.GetComponent<TilemapRenderer>().enabled = false;

            PaintRect(floorMap, floor, -14, 14, -9, 9);
            PaintRect(sanctuaryMap, sanctuary, -5, 5, 5, 8);
            PaintPews(furnishingsMap, pew);
            PaintWalls(collisionMap, wall);

            CreateMarker(levelRoot.transform, "Nave / 1st-person starting area", new Vector3(0f, -6f, 0f));
            CreateMarker(levelRoot.transform, "Sanctuary / altar area", new Vector3(0f, 7f, 0f));
            CreateMarker(levelRoot.transform, "Central aisle", new Vector3(0f, 0f, 0f));

            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.SaveAssets();
            Selection.activeGameObject = levelRoot;
            Debug.Log("Created ChapelPrototype with rectangular Tilemap Palette and four empty RuleTiles.");
        }

        private static void EnsureProjectFolders()
        {
            EnsureFolder("Assets", "InPeaceTilemap");
            EnsureFolder(Root, "Tiles");
            EnsureFolder(Root, "Palettes");
            EnsureFolder(Root, "Scenes");
        }

        private static void EnsureFolder(string parent, string name)
        {
            string path = parent + "/" + name;
            if (!AssetDatabase.IsValidFolder(path))
            {
                AssetDatabase.CreateFolder(parent, name);
            }
        }

        private static void CreatePaletteIfMissing()
        {
            const string paletteName = "ChapelTilePalette";
            string paletteAssetPath = PalettePath + "/" + paletteName + ".prefab";
            if (AssetDatabase.LoadAssetAtPath<GameObject>(paletteAssetPath) != null)
            {
                return;
            }

            GridPaletteUtility.CreateNewPalette(
                PalettePath,
                paletteName,
                GridLayout.CellLayout.Rectangle,
                GridPalette.CellSizing.Automatic,
                new Vector3(1f, 1f, 0f),
                GridLayout.CellSwizzle.XYZ,
                TransparencySortMode.Default,
                new Vector3(0f, 0f, 1f));
        }

        private static RuleTile GetOrCreateRuleTile(string name, Tile.ColliderType colliderType)
        {
            string path = TilesPath + "/" + name + "_RuleTile.asset";
            RuleTile ruleTile = AssetDatabase.LoadAssetAtPath<RuleTile>(path);
            if (ruleTile != null)
            {
                return ruleTile;
            }

            ruleTile = ScriptableObject.CreateInstance<RuleTile>();
            ruleTile.name = name + " Rule Tile";
            ruleTile.m_DefaultSprite = null;
            ruleTile.m_DefaultColliderType = colliderType;
            ruleTile.m_TilingRules = CreateEmptyRules(colliderType);
            AssetDatabase.CreateAsset(ruleTile, path);
            return ruleTile;
        }

        // A fully connected rule plus a fallback. Both include a null sprite entry on purpose,
        // so the assets remain valid empty RuleTiles until final art is provided.
        private static List<RuleTile.TilingRule> CreateEmptyRules(Tile.ColliderType colliderType)
        {
            return new List<RuleTile.TilingRule>
            {
                new RuleTile.TilingRule
                {
                    m_Neighbors = new List<int>
                    {
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This,
                        RuleTile.TilingRuleOutput.Neighbor.This
                    },
                    m_NeighborPositions = new List<Vector3Int>
                    {
                        new Vector3Int(-1, 1, 0), new Vector3Int(0, 1, 0), new Vector3Int(1, 1, 0),
                        new Vector3Int(-1, 0, 0),                              new Vector3Int(1, 0, 0),
                        new Vector3Int(-1, -1, 0), new Vector3Int(0, -1, 0), new Vector3Int(1, -1, 0)
                    },
                    m_Sprites = new Sprite[] { null },
                    m_ColliderType = colliderType
                },
                new RuleTile.TilingRule
                {
                    m_Neighbors = new List<int>(),
                    m_NeighborPositions = new List<Vector3Int>(),
                    m_Sprites = new Sprite[] { null },
                    m_ColliderType = colliderType
                }
            };
        }

        private static Tilemap CreateTilemap(Transform parent, string name, int sortingOrder, bool addCollider)
        {
            GameObject tilemapObject = new GameObject(name, typeof(Tilemap), typeof(TilemapRenderer));
            tilemapObject.transform.SetParent(parent);
            TilemapRenderer renderer = tilemapObject.GetComponent<TilemapRenderer>();
            renderer.sortOrder = TilemapRenderer.SortOrder.TopRight;
            renderer.sortingOrder = sortingOrder;

            if (addCollider)
            {
                tilemapObject.AddComponent<TilemapCollider2D>();
            }

            return tilemapObject.GetComponent<Tilemap>();
        }

        private static void PaintPews(Tilemap tilemap, TileBase pew)
        {
            for (int y = -5; y <= 3; y += 3)
            {
                PaintRect(tilemap, pew, -11, -3, y, y + 1);
                PaintRect(tilemap, pew, 3, 11, y, y + 1);
            }
        }

        private static void PaintWalls(Tilemap tilemap, TileBase wall)
        {
            PaintRect(tilemap, wall, -14, 14, -9, -9);
            PaintRect(tilemap, wall, -14, 14, 9, 9);
            PaintRect(tilemap, wall, -14, -14, -8, 8);
            PaintRect(tilemap, wall, 14, 14, -8, 8);
        }

        private static void PaintRect(Tilemap tilemap, TileBase tile, int minX, int maxX, int minY, int maxY)
        {
            for (int y = minY; y <= maxY; y++)
            {
                for (int x = minX; x <= maxX; x++)
                {
                    tilemap.SetTile(new Vector3Int(x, y, 0), tile);
                }
            }
        }

        private static void CreateMarker(Transform parent, string name, Vector3 position)
        {
            GameObject marker = new GameObject(name);
            marker.transform.SetParent(parent);
            marker.transform.position = position;
        }
    }
}
