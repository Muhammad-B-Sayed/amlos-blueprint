# Credits for the 3D room assets

The textures, models, light map and studio panorama listed below come from Poly Haven and are CC0 (public domain, no attribution required): https://polyhaven.com/license. We credit the authors anyway. All were downloaded in November 2026, resized, and saved as WebP or GLB. Nothing here shows a person.

The `scans/` folder has its own credits.

| File | Source | Author | Licence | What we changed |
| --- | --- | --- | --- | --- |
| `textures/wall_plaster_color.webp` | https://polyhaven.com/a/painted_plaster_wall | Amal Kumar | CC0 | 1024 px; lightened to off-white, less saturation and contrast |
| `textures/wall_plaster_normal.webp` | https://polyhaven.com/a/painted_plaster_wall | Amal Kumar | CC0 | 1024 px |
| `textures/floor_vinyl_color.webp` | https://polyhaven.com/a/linoleum_brown | Rob Tuytel | CC0 | 1024 px; recoloured from brown to a light warm grey |
| `textures/floor_vinyl_rough.webp` | https://polyhaven.com/a/linoleum_brown | Rob Tuytel | CC0 | 512 px, greyscale |
| `textures/ceiling_tile_color.webp` | https://polyhaven.com/a/white_stucco | Amal Kumar | CC0 | 1024 px; paler, with a 2 ft tile grid and T-bar lines drawn on top (our own drawing, also CC0) |
| `textures/ceiling_tile_normal.webp` | https://polyhaven.com/a/white_stucco | Amal Kumar | CC0 | 512 px |
| `textures/wood_top_color.webp` | https://polyhaven.com/a/white_oak_veneer | Jenelle van Heerden | CC0 | 1024 px |
| `textures/wood_top_rough.webp` | https://polyhaven.com/a/white_oak_veneer | Jenelle van Heerden | CC0 | 512 px, greyscale |
| `env/hospital_room_neutral_1k.hdr` | https://polyhaven.com/a/hospital_room | Oliksiy Yakovlyev | CC0 | 1k HDR; warm colour cast removed (red x0.96, blue x1.30). Checked by eye: an empty treatment room, no people |
| `models/metal_office_desk.glb` | https://polyhaven.com/a/metal_office_desk | Ulan Cabanilla | CC0 | 1k glTF to GLB, meshopt compression, textures 512 px WebP |
| `models/drawer_cabinet.glb` | https://polyhaven.com/a/drawer_cabinet | Ulan Cabanilla | CC0 | 1k glTF to GLB, meshopt compression, textures 512 px WebP |
| `models/wall_clock.glb` | https://polyhaven.com/a/wall_clock | PierreB3D | CC0 | 1k glTF to GLB, meshopt compression, textures 512 px WebP |
| `panos/poly-haven-studio.jpg` | https://polyhaven.com/a/poly_haven_studio | Greg Zaal | CC0 | The tonemapped 8192 px JPG resized to 6000 x 3000 and saved as JPG (quality 5 in ffmpeg). A 360 photo of an office, used by the 360 photos look. Checked by eye at full size: no people, and no faces on the screens |
| `manifest.json` | Written for this project | | CC0 | |

## Leipzig council chamber, 360 photos

Joachim Köhler photographed the council plenary chamber in Leipzig's New Town Hall on 3 February 2025 and published the 360° images on Wikimedia Commons under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each original is a 16000 x 8000 equirectangular JPG; we resized every one to 8192 x 4096 and saved it as JPG. Nothing else was changed. Shown on screen as "360 photos: Joachim Köhler, CC BY-SA 4.0, via Wikimedia Commons". The room is empty in every photo; the only people are the historical figures in the paintings on the walls. The room viewer uses five positions. The source release includes only those five photos.

| File | Commons file page | Author | Licence |
| --- | --- | --- | --- |
| `panos/leipzig/north-middle.jpg` | https://commons.wikimedia.org/wiki/File:Leipzig-Neues-Rathaus-Ratsplenarsaal-Nordseite-Mitte-IMG_5303-8x5B-360x180G-PanoS-03-02-2025.jpg | Joachim Köhler | CC BY-SA 4.0 |
| `panos/leipzig/south-east-corner.jpg` | https://commons.wikimedia.org/wiki/File:Leipzig-Neues-Rathaus-Ratsplenarsaal-S%C3%BCdost-Ecke-IMG_5068-8x5B-360x180G-PanoS-03-02-2025.jpg | Joachim Köhler | CC BY-SA 4.0 |
| `panos/leipzig/south-middle-a.jpg` | https://commons.wikimedia.org/wiki/File:Leipzig-Neues-Rathaus-Ratsplenarsaal-S%C3%BCdseite-Mitte-IMG_5183-8x5B-360x180G-PanoS-03-02-2025.jpg | Joachim Köhler | CC BY-SA 4.0 |
| `panos/leipzig/south-west-corner-a.jpg` | https://commons.wikimedia.org/wiki/File:Leipzig-Neues-Rathaus-Ratsplenarsaal-S%C3%BCdwest-Ecke-IMG_5123-8x5B-360x180G-PanoS-03-02-2025.jpg | Joachim Köhler | CC BY-SA 4.0 |
| `panos/leipzig/south-west-corner-b.jpg` | https://commons.wikimedia.org/wiki/File:Leipzig-Neues-Rathaus-Ratsplenarsaal-S%C3%BCdwest-Ecke-IMG_5368-8x5B-360x180G-PanoS-03-02-2025.jpg | Joachim Köhler | CC BY-SA 4.0 |

## University of Toronto, Convocation Hall

The model uses the university's [stage dimensions](https://lsm.utoronto.ca/conhall/images/stage_dims.pdf), [seating plans](https://lsm.utoronto.ca/conhall/rental2b.html) and the City of Toronto's [heritage report](https://www.toronto.ca/legdocs/mmis/2026/pb/bgrd/backgroundfile-289429.pdf). The modeled seat count comes from the seating charts. Balcony and ceiling heights are estimates.

The two views in `panos/hall/` are AI-generated illustrations of the hall, one from the centre aisle and one from the stage. They approximate an empty interior. Seats, lighting, the organ and other details can differ between views and from the building. They are independent of the camera calculations.

Photo references include Jeff Hitchcock's [stage and galleries](https://www.flickr.com/photos/91281489@N00/24446227255/) and [seating](https://www.flickr.com/photos/91281489@N00/24420023396/), both [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). I used reduced reference images to generate new viewpoints.

The reference sheet also included [UofT Grad, The stage is set](https://www.flickr.com/photos/12494132@N00/3640963780/) by Blaise Alleyne, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). The original photographs are not bundled.
