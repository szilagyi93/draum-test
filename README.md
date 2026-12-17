# Plasma City / Overkill

Windowsos Unreal Engine 5.6 FPS-prototípus. Az új projekt az Overkill mappában van. A korábbi Godot-verzió a plasma-native ágon maradt. Qwen és WSL nélkül induló változatnak készült.

## District Zero – éjszakai piac

Az Enter az új piaci negyedben kezd. A címképernyőn az F2 vagy a mód neve újratölti a pályát, sorrendben District Zero, VOLT 09 bandák, öthullámos aréna. Az újrakezdés megőrzi a választást a játék bezárásáig.

* A zebrán túl mindkét oldalon három üzletet találsz. A nyitott bejáratok mellett a kékes ablakok és az alattuk lévő panelek szétlőhetők. A polcokon és a pulton lévő készlet, a pultok, az emeleti fekhelyek és az üzemanyagtartályok is sérülnek. A tartószerkezetek épek maradnak.
* A két oldalsó rámpa az emeleti szobákhoz vezet. A piac túloldalán a régi rakodó, a felső híd és a tankudvar következik.
* Tizenkét civil járja az alsó és felső utat. Közelről integetnek és feliratban köszönnek. Ha rálátnak a fegyverhasználatodra, menekülnek és járőrt hívnak. Négy másodperc után legfeljebb két kék járőr érkezik, ha van szabad hely. A civil szereplők nem sebezhetők. A járőrökkel nem köthető szövetség.
* A magasban lebegő járművek háttérforgalmat adnak. A narancssárga futárdrónt eltalálva továbbra is EMP-t válthatsz ki. A POWER relé kiiktatja a körzet világítását.
* A ZeroModels.h saját, keresztmetszetekből épülő háromszöghálóit a beépített ProceduralMeshComponent modul rajzolja. A karakterek ízületeit kód mozgatja. Nincs szükség külső modellcsomagra. A rombolás és a szereplők állapota a pálya újratöltéséig él.

## VOLT 09 – első tűzharc

* Szabad játékban figyeld a pult fölötti futárdrónt. Két közvetlen találat vagy egy legalább 65 sebzésű lövedék kiüti a narancssárga magot. A jutalom legfeljebb 20 HP, azonnali kitérés és 5 másodperc túlhajtás. A 12,5 méteren belüli ellenfelek 2,2 másodpercre elkábulnak. A drón 18 másodperc múlva tér vissza.
* A lila optikás mesterlövész célzása nagyjából egy másodpercig tart. Az utolsó harmadban már nem követi a mozgásod. Lépj oldalra, keress fedezéket vagy szakítsd meg találattal a célzását.
* A közelharcos borostyánszínű jelzés után egyenes vonalban rohamoz. Oldalra kitérve a roham végén rövid ideig védtelenül találod.
* A lövés képkockáján indul a fegyver hátramozdulása. A sörétes erősebben hátralöki a célpontot. A fejlövést vastag fehér találatjel és külön felirat mutatja.

## Bandák – szabad játék

A bandaháború a District Zero és a VOLT 09 szabad játékában is aktív.

* A türkiz ION és a rózsaszín RAZOR egymásra is lő. Függetlenként 9 méteren belül rád is támadhatnak. A T rádióval az ION, majd a RAZOR oldalára állhatsz, végül ismét független leszel. Váltásonként 8 másodpercet kell várni.
* A közelben lévő szövetségesek követnek, ha éppen nincs célpontjuk. Saját találatnál a szövetség felbomlik. Az eltalált banda 12 másodpercig messzebbről is üldöz. A bandák egymás elleni győzelmeiért nem jár pont. A városban legfeljebb 12 harcképes bandatag lehet egyszerre, folyamatosan érkezik utánpótlás.
* Jelölj meg több ellenfelet a paintballal, majd nyomj Z-t. A 6 másodperces jelölés 27 méteren belül elektromos kisüléssel aktiválható. A találat 115 sebzést okoz, elkábítja a túlélőt és újra használhatod a kitérést. A kisülés 4 másodperc alatt töltődik újra. A festék megmarad.
* Ha egy ellenséges lövész tartósan rálát a pozíciódra, aknatüzet kérhet. A piros kör a becsapódás helyén marad. 1,65 másodperced van kijutni belőle.
* A szabad játékban nincs kötelező sorrend vagy győzelmi feltétel. A tankot bármikor megtámadhatod.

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

## RIPSAW és OVERDRIVE

Tartsd nyomva a V gombot a forgó pengéhez. Hatótávja nagyjából két méter. A SPLAT-36 találata hat másodpercre megjelöli az ellenfelet. A penge ezalatt 2,6-szeres sebzést okoz. Közelről megjelenik a V jelzés. Aktív ellenfél eltalálásakor a penge három életerőt ad és újra használhatod a kitérést.

Három kiiktatás után öt másodpercig tart az OVERDRIVE, ha két kiiktatás között legfeljebb 4,25 másodperc telik el. Az aktuális tár megtelik, a mozgás 32%-kal gyorsul, a lövés és az újratöltés időzítője 52%-kal gyorsabban jár. A három csík a sorozatot mutatja. Egy harcképtelen ellenfél csak egyszer számít.

A lövészek rövid fényjelzést adnak sorozat előtt. Ha közben fedezékbe húzódsz, a sorozatot az utolsó látott pontra fejezik be. Az ép lábú, könnyű ellenfelek kitérhetnek egy látható lövedék elől, utána 2,25 másodpercig újra támadhatók kitérés nélkül.

## IRON BASIN

A CARGO 77 felirat alatt menj át a tankudvarba. Az oldalsó rámpák a felső átkelőre vezetnek. Az arénában a győzelemhez állítsd meg az öt hullámot és semmisítsd meg az ellenséges T-91 tankot. Ha a lánctalp tönkremegy, a tank megáll. A torony sérülésével hét másodpercre elnémíthatod az ágyút. A narancssárga gyenge pontok találata sokkal többet sebez. Az EMP öt másodperces zavarást okoz. A KITÉRÉS feliratnál mozdulj ki a célrögzítésből.

A négy körzetben külön lőhetők a lámpatestek. A sárga, csíkos POWER kapcsolószekrény a teljes helyi világítást lekapcsolja. A sötétítés 250 pontot és nyolc másodpercig gyorsabb kitérés-újratöltést ad. A zseblámpa és a tüzelés felfedheti a helyzeted. Az összes festékfolt folyamatosan fénylik, és a régebbi találatok is vetnek fényt. Az egymáshoz közeli foltok egy 54 cm-es cellán belül az első találat fényforrását használják. A pigment saját színe ettől független.

A kézre és lábra célzott közvetlen találatok külön sérülést okoznak. Két láb nélkül az ellenfél egy helyben marad, de fegyverrel még tüzelhet. A harcképtelen ellenfél élve maradhat, a hullám továbblép. Égés, robbanás és törzstalálat továbbra is halálos lehet.

## VOLT 09

Aréna módban Enter után öt hullámban 35 ellenfél érkezik. A VOLT 09 mögött találod a CARGO 77 rakodóudvart. A két oldalsó erkélyen át újabb rámpák vezetnek fel a SKYLINE hídra. Az utolsó két ellenfél irányát és távolságát a célkereszt körül látod. A két oldalsó rámpán elérhető erkélyekről a tánctérre látsz. Törd át a VIP-panelek alsó sorait, vagy lődd a narancssárga tartályokat. A robbanás téged is sebez. Minden még harcképes ellenfél megölése 8 életerőt ad, három másodpercen belül újabb találati sorozattal nő a pontszorzó.

## Kezelés

A P menüben fel/le nyíllal válassz sort, balra/jobbra állítsd az értéket. Gombcseréhez Enter, majd az új gomb. Foglalt gombnál a két művelet helyet cserél. P megszakítja a hozzárendelést. A Backspace visszaállítja az alapvezérlést és az érzékenységet. A beállítások a GameUserSettings.ini fájlba kerülnek. A főmenü és a fegyvertár egérrel is használható. Húzd a csúszkát, vagy kattints egy műveletre, majd nyomd meg a kívánt gombot. Az alapérzékenység 180%. Az első frissítés a korábbi 100%-os beállítást alapértéknek veszi. Más mentett értéket megtart.

| Alapgomb | Funkció |
| --- | --- |
| V nyomva | RIPSAW forgó penge |
| G | M-8 félautomata pisztoly, ismét megnyomva visszaváltás |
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
| A / 1 | SPLAT-36 | Festékgolyók, három lövésenként színváltás | 36 |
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

A SPLAT-36 sebez és színes nyomot hagy a falakon, tárgyakon és testrészeken. A festékfoltoknak nincs időkorlátjuk vagy darabszám miatti törlésük. A hordozó tárgy eltávolításakor a festék az alatta talált felületre kerül. A pálya újratöltése törli a foltokat. A folyamatos festés növeli a memóriaigényt. K kikapcsolja a következő véres hatásokat, a festék továbbra is látható.

Az emberi zsoldosok és a páncélosok szabályalapú útkeresést használnak. A lövészek fedezéket keresnek, oldalaznak és a játékos mozgása elé céloznak. A térkép a rombolás után újra ellenőrzi a járható helyeket. A pályára szabott útvonalteszt a szintek közötti kapcsolatokat vizsgálja, a tényleges ütközéseket Unrealben kell ellenőrizni.

## Ellenőrzés és korlátok

A GitHub Actions önálló C++ teszteket futtat a fegyverek, az égés, a robbanás és a röppálya szabályaira. Ellenőrzi a PowerShell és a Python szintaxisát és a projekt JSON-ját. Az Unreal fordítást, a megjelenítést és a Windows-csomagolást külön kell tesztelni.

Háromszintes klub és rakodóudvar, kijelölt rombolható tárgyak, programból összeállított geometrikus karakterek és szintetizált hangok. A tartószerkezet fix. Nincs kész EXE a repóban.
