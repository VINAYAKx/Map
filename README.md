# Map

A living city game map built on `city_test.glb`: lit windows, river, traffic, people,
trees, day and night, sound, and orbit, fly, walk and drive controls for touch and keyboard.

Run `node scripts/test-physics.mjs` to check the physics.

## Play from a link (GitHub Pages)
Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`, Save.
After a few minutes the game is at https://vinayakx.github.io/Map/

The old single-model viewer is `viewer.html` (Codespaces only).

## Run in GitHub Codespaces
1. Code > Codespaces > Create codespace on main.
2. In the terminal: `npm install` (if it has not run), then `npm run dev`.
3. Open the Ports tab and open port 5173.

`npm run inspect` prints each model's size, triangles, materials and credits.

## Credits
- [Dynjandi iceland waterfall scan](https://sketchfab.com/3d-models/dynjandi-iceland-waterfall-scan-abb695f731c542529fa07c8b1a2ad6b6) by [Miguel Bandera](https://sketchfab.com/miguelbandera), [CC-BY-NC-SA-4.0](http://creativecommons.org/licenses/by-nc-sa/4.0/) (non-commercial, share alike)
- [Snowy Mountain - Terrain](https://sketchfab.com/3d-models/snowy-mountain-terrain-9fa3c56fd32746bcb0e06cd2c4229ca0) by [artfromheath](https://sketchfab.com/artfromheath), [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/)
- [city test](https://sketchfab.com/3d-models/city-test-39847201bf9f4338a76ba39a53b5da1f) by [vanogetashvili](https://sketchfab.com/vanogetashvili), [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/)

The city model's layer names indicate OpenStreetMap data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- [New York City](https://sketchfab.com/3d-models/new-york-city-4737b6ee73ed4634ad5b414558fdfa45) by [golukumar](https://sketchfab.com/mortalityrexotable), [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/)
