# 3D素材のクレジット

リアル版（`/3d.html?style=real`）で使っている素材のクレジットです。
人物（`people/`）は Microsoft Rocketbox の MIT ライセンスで、著作権表示とライセンス文を `people/LICENSE-Rocketbox.md` に同梱しています。
それ以外はすべて CC0 1.0（パブリックドメイン）で、表記の義務はありませんが、感謝をこめて記します。

| 場所 | 素材 | 作者・配布元 | ライセンス |
|---|---|---|---|
| `people/*.glb` | Microsoft Rocketbox Avatar Library：Male_Adult_03/06/08/09/12/16、Female_Adult_01/02/04/05/15、Male_Child_01、Female_Child_01、動き m/f_walk_neutral_01・m/f_idle_breathe_01・m/f_gestic_talk_relaxed_01（Web用に変換・縮小） | Microsoft（https://github.com/microsoft/Microsoft-Rocketbox） | MIT（Copyright (c) 2020 Microsoft） |
| `props/tree_small.glb` | tree_small_02 | Poly Haven（https://polyhaven.com/a/tree_small_02） | CC0 1.0 |
| `props/jacaranda.glb` | jacaranda_tree | Poly Haven | CC0 1.0 |
| `props/street_lamp.glb` | street_lamp_01 | Poly Haven | CC0 1.0 |
| `props/bench.glb` | painted_wooden_bench | Poly Haven | CC0 1.0 |
| `props/utility_box.glb` | utility_box_01 | Poly Haven | CC0 1.0 |
| `props/manhole.glb` | water_manhole_cover | Poly Haven | CC0 1.0 |
| `props/pole.glb` | modular_electricity_poles（preset_02 だけ） | Poly Haven | CC0 1.0 |
| `props/shrub.glb` | shrub_01 | Poly Haven | CC0 1.0 |
| `props/grass.glb` | grass_medium_01 | Poly Haven | CC0 1.0 |
| `tex/*` | asphalt_02, concrete_pavement_02, leafy_grass, japanese_cedar_planks, painted_plaster_wall, grey_roof_tiles, clay_roof_tiles_02, grey_plaster_02, brown_planks_05, gravel_road, snow_02 | Poly Haven | CC0 1.0 |
| `sky/day.hdr` `sky/evening.hdr` `sky/overcast.hdr` | kloofendal_48d_partly_cloudy_puresky, qwantani_dusk_2_puresky, kloofendal_overcast_puresky | Poly Haven | CC0 1.0 |

スマホで動くように、`tools/3d-assets/` のスクリプトで、葉や三角形を減らし、テクスチャを512pxに縮め、meshoptで圧縮しています（元の素材から形を変えています）。
