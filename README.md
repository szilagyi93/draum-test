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

| Gomb | Funkció |
| --- | --- |
| WASD, Shift, dupla Space, X | Mozgás, sprint, dupla ugrás, kitérés |
| Bal és jobb egérgomb | Tűz és célzás |
| 1, 2, 3 | Ívelt röppályájú plazmagolyók, lángszóró, duplacsövű |
| R | Újratöltés, kör végén újrakezdés |
| P, K | Harc szüneteltetése, véres hatások kapcsolása a következő találatokra |
| F5, F10 | Pálya újraindítása, kilépés |

## Ellenőrzés és korlátok

A GitHub Actions önálló C++ teszteket futtat a fegyverek, az égés, a robbanás és a röppálya szabályaira. Ellenőrzi a PowerShell és a Python szintaxisát és a projekt JSON-ját. Az Unreal fordítást, a megjelenítést és a Windows-csomagolást külön kell tesztelni.

Egy klub, kijelölt rombolható tárgyak, programból összeállított geometrikus karakterek és szintetizált hangok. A tartószerkezet fix. Nincs kész EXE a repóban.
