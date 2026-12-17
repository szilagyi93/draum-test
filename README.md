# Plasma City / Overkill

Windowsos Unreal Engine 5.6 FPS-prototípus. Az új projekt az Overkill mappában van. A korábbi Godot-verzió a plasma-native ágon maradt. Qwen és WSL nélkül induló változatnak készült.

## Első indítás

Git for Windows, Unreal Engine 5.6, Visual Studio 2022 (Game development with C++, MSVC v143 és Windows SDK) szükséges. Egyedi motorútvonalnál állítsd az UE_ROOT változót a motort tartalmazó könyvtárra, például D:\Epic\UE_5.6.

```powershell
Set-Location C:\AI\game
git clone --branch overkill-ue5 --single-branch https://github.com/szilagyi93/draum-test.git PlasmaOverkill
.\PlasmaOverkill\OVERKILL.bat
```

Ezután elég az OVERKILL.bat. A megfelelő Git-ágon fast-forward frissítést kér, fordítja az editor modult, majd az Unreal Python bővítményével előállítja a négy hiányzó anyagot és -game módban indít. A régi Godot-indítók másik játékot nyitnak meg.

- OVERKILL.bat -Offline kihagyja a Git-frissítést.
- OVERKILL.bat -Package külön Windows Development buildet készít az Overkill\Archive mappába és elindítja. A teljes kimeneti mappát tartsd együtt.
- Hiba esetén a fordítási kimenetet és az Overkill\Saved\Logs mappát ellenőrizd.

## VOLT 09

Enter után három hullámban 14 ellenfél érkezik. A két oldalsó rámpán elérhető erkélyekről a tánctérre látsz. Törd át a VIP-panelek alsó sorait, vagy lődd a narancssárga tartályokat. A robbanás téged is sebez. Minden kiiktatás 8 életerőt ad, három másodpercen belül újabb találati sorozattal nő a pontszorzó.

## Kezelés

A P menüben fel/le nyíllal válassz sort, balra/jobbra állítsd az értéket. Gombcseréhez Enter, majd az új gomb. Foglalt gombnál a két művelet helyet cserél. P megszakítja a hozzárendelést. A Backspace visszaállítja az alapvezérlést és az érzékenységet. A beállítások a GameUserSettings.ini fájlba kerülnek. A menü billentyűzettel kezelhető.

| Alapgomb | Funkció |
| --- | --- |
| WASD, Shift, dupla Space, X | Mozgás, sprint, dupla ugrás, kitérés |
| Q / E nyomva | Kihajolás balra / jobbra. A fejedet ilyenkor is eltalálhatják. |
| Bal és jobb egérgomb | Tűz és célzás |
| F | Lámpa |
| Tab | Fegyvertár, nyilakkal válassz, Enterrel szereld fel |
| 1–9, 0 | A csoport tíz fegyvere sorrendben |
| B, görgő | Csoportváltás, léptetés mind a húsz fegyveren |
| R | Újratöltés, kör végén újrakezdés |
| P, K | Beállítások, véres hatások be/ki a következő találatokra |
| F5, F10 | Pálya újraindítása, kilépés |

### Fegyvertár

| Csoport és gomb | Név | Hatás | Tár |
| --- | --- | --- | --- |
| A / 1 | Kinetic | Plazmagolyók | 36 |
| A / 2 | Inferno | Lángszóró · utóégés | 90 |
| A / 3 | Breach | Duplacsövű sörétes | 2 |
| A / 4 | Prism | Folyamatos lézer | 80 |
| A / 5 | Frag | Pattanó kézigránát | 4 |
| A / 6 | Hailstorm | Aknavető · magas ív | 3 |
| A / 7 | Tripwire | Tapadó közelségi akna | 5 |
| A / 8 | Longbow | Átütő sínágyú | 4 |
| A / 9 | Arc | Láncvillám | 12 |
| A / 0 | Frost | Fagyasztó sorozat | 24 |
| B / 1 | Reaper | Életerőt szív | 10 |
| B / 2 | Wasp | Célkövető rakéta | 5 |
| B / 3 | Blackout | EMP · területi bénítás | 3 |
| B / 4 | Singularity | Gravitációs behúzás | 3 |
| B / 5 | Razor | Pattogó korong | 9 |
| B / 6 | Needle | Precíziós fejlövés | 8 |
| B / 7 | Cyclone | Hatcsövű gépágyú | 130 |
| B / 8 | Hellfire | Gyújtósörét | 6 |
| B / 9 | Trident | Háromágú sortűz | 18 |
| B / 0 | Judgement | Nehéz robbanótöltet | 1 |

A Singularity lövedékével húzd egy helyre az ellenfeleket, majd válts az Arc láncvillámára. A Blackout rövid időre megbénítja a csoportot. A robbanótöltetekkel vigyázz közelről, a hatásuk fedezéken át is érvényesül. Az akna becsapódáskor élesedik, 24 másodperc után magától robban.

## Ellenőrzés és korlátok

A GitHub Actions önálló C++ teszteket futtat a fegyverek, az égés, a robbanás és a röppálya szabályaira. Ellenőrzi a PowerShell és a Python szintaxisát és a projekt JSON-ját. Az Unreal fordítást, a megjelenítést és a Windows-csomagolást külön kell tesztelni.

Egy klub, kijelölt rombolható tárgyak, programból összeállított geometrikus karakterek és szintetizált hangok. A tartószerkezet fix. Nincs kész EXE a repóban.
