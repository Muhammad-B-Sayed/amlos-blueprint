# Capture test fixtures

`apartment-raw-15k.bin`: 15,000 splat centres from the sample scan `public/room3d/scans/apartment.sog`
(SA3D_R&D_XP47 by Stephane Agullo, CC BY 4.0, see `public/room3d/scans/CREDITS.md`). Little-endian
Float32, x y z per point, in the file's own axes and units (metres, y down), exactly as Spark's
`SplatMesh.forEachSplat` reads them. An even subsample of the splats with opacity at least 0.1.
Used by `fit-real.test.ts` to check the automatic fit and the line-up maths on real data.
