# Plasma City • Ködpiac

![Játékkép a Ködpiacról](last-signal/market.png)

A **Belépek a negyedbe** gomb szabad városéletet indít. A 48 induló lakó saját napirend szerint él. Délután négykor érkezel. Menj a csíkos piaci sátorhoz, a körön belül G-vel vegyél vacsorát, E-vel szólíts meg valakit. Megkínálhatod, aztán meghívhatod a teaházba. Este hat után kövesd a lakókat a Fényklubba.

| Gomb | Szabad mód |
| --- | --- |
| WASD, Shift, Space, V | Séta, futás, ugrás, nézetváltás |
| Q, X | Visszhangszkenner (18 mp töltés) és fáziskitörés (7 mp töltés) |
| Tab | Az aktuális szint térképe, liftek és lakók |
| J | Hírek, családok, lakók és hatórás időugrás |
| E | Beszélgetés a közelben, ajándék, közös program |
| G | Helyszíni lehetőség, például vásárlás, munka vagy pihenés |
| L | Fegyver elővétele vagy elrakása |
| 0, 1, 2 | Ököl, VX–7 puska, S–10 pisztoly |
| 3, 4, 5 | Lángszóró, gránát, sokkolóbot |
| 6, 7, 8 | Graviton, villámlánc, időzár |
| I | Hangpróba, a némítást is feloldja |
| F | Egy mondat, automatikus befejezés csendnél |
| T, B | Mikrofon nyomva tartva, magyar / angol bemenet |
| U | Csak a zene be és ki |
| Y | Drónpróba indítása vagy leállítása a negyedben |
| H | Közeli sérült ellátása, kötszerpótlás a klinikán G-vel |
| N | Egyszerű angol beszéd be és ki, bekapcsoláskor hangpróba |
| M | Minden hang némítása |
| K | Véres effektek és látható végtagsérülések be és ki |
| P, Esc | Szünet, visszalépés |

A P menüben az Új város gomb megerősítés után újraindítja a teljes Ködpiacot. Ezzel az összes kapcsolat, emlék, lakó és hír törlődik.

### Három bejárható szint

A Ködpiac fölött a Neonárkád játékterme, rádióstúdiója, bárja és kapszulaháza vár. A Tetőkertben üvegház, kilátó, szabadtéri színpad és lakóudvar található. A szintek külön pályák, két közös lifttel. Az indulástól kissé balra előtted keresd a fénykört. A G a következő szintre visz, az R elrakott fegyvernél az előzőre. A felső szintek saját akadályokat és gyalogos útvonalakat kaptak. A szintváltás megszakítja az aktív drónpróbát. Naponta másik emeleten indul koncert, játéktermi fesztivál vagy tetőkerti csillagest; a lakók odaindulnak, a klubban táncolnak. Q-val türkiz jelölést kapsz a közelben lévő felnőttekről és a kíváncsi lakókról. X rövid fáziskitöréssel ránt ki a tűzvonalból.

A lakók is használják a lifteket. Szabadidőben számít a társaság, a korábbi konfliktusok, a személyiség és a veszélyes helyszínek. A stúdióban vagy az üvegházban műszakot vállalhatsz. A közös programokhoz G-vel csatlakozhatsz. A J megmutatja, ki melyik szinten van. Meglévő mentésnél a játék egyszer ad hozzá 24 új lakót. Az összlétszám születések és halálesetek miatt eltérhet.

### Megszólítás és veszélyérzet

A szabad negyedben menj közel egy lakóhoz, és nézz felé elrakott fegyverrel. Magától megszólíthat. Az E gombbal válaszolhatsz. A lakók egyszerű angol mondatokat használnak, rád néznek és integetnek, amikor megszólítanak. A kíváncsiak a személyiségedről és arról kérdeznek, melyik emeletet szereted. A Qwen a szintet, eseményt, munkát és korábbi emlékeket is megkapja, a válaszod pedig módosíthatja a bizalmat és a közös programokat. Magyarul és angolul is írhatsz nekik. A Windowsos játékszerver a telepített beszédhangokból készít WAV-ot, lehetőleg angol hanggal. A böngésző a zenével közös hangkimeneten játssza le. Tartalékként helyi böngészőhangot keres. Az I gomb rövid sípolást és angol tesztmondatot indít. Ha csak a sípolást hallod, nézd meg a hangállapotot a bal alsó sarokban. Ha semmit, ellenőrizd a böngészőlap némítását és a Windows hangerőkeverőben a böngésző kimenetét. A Qwen a szöveget állítja elő. A sürgős figyelmeztetésekhez nem kell kivárni a modell válaszát.

Ha fegyvert szegezel egy felnőttre, aki lát, feltarthatja a kezét és segítségért kiálthat. L-lel időben elteheted a fegyvert. A szemtanúk elmenekülnek, a sérültek a klinikára igyekeznek. A felnőtt lakók maradandó sérülést szenvedhetnek és meghalhatnak. A lángszóró begyújtja a találatot kapó felnőtteket; a lángok és parázs pár másodpercig láthatók, a pánikban lévő lakók menekülnek. A lövések és robbanások nagyobb vérpermetet, tartósabb vérfoltokat és forgó végtagdarabokat hagynak. A karaktereken külön nyak, váll, könyök, csukló, kéz, csípő és térd látszik; járáskor a végtagok mozognak, megszólításkor integetnek. Ez a drónpróba közben is érvényes. A K csak a látványt kapcsolja ki. A gyerekek veszély esetén menedékbe vonulnak és nem sebezhetők.

### Élő beszélgetés a Ködpiacon

Windows alatt a mikrofonos változatot a **MIC.cmd** indítja. A Node.js mellé npm is kell. Első indításkor az indító a játékmappában telepíti a Transformers.js 3.8.1 csomagot, majd a szerver betölti a többnyelvű Whisper Base modellt (onnx-community/whisper-base, q8). Az első letöltéshez internet szükséges. A konzolban várd meg a „Whisper ready” sort. A Qwen 4 továbbra is a Basaltban fusson. A normál START.cmd és a gépelés a beszédcsomag nélkül is működik.

1. Menj oda egy lakóhoz, vagy várd meg, amíg megszólít. Nyomd meg egyszer az F-et vagy tartsd nyomva a T gombot, engedélyezd a böngészőnek a mikrofont. Ha az első engedélykérés megszakítja a játékot, térj vissza, és nyomd le ismét a T-t.
2. A „Beszélj!” feliratnál mondd el a kérdésed, majd engedd el a T-t. F módban közel egy másodperc csend vagy egy újabb F lezárja a felvételt. A B magyar és angol bemenet között vált. A válasz egyszerű angol. Az N az angol beszédhangot kapcsolja.
3. Felvétel közben az Esc megszakítja a kérést. A felvétel legfeljebb 12 másodperc. A hang kizárólag a helyi játékszerverre megy. A Whisper a processzoron fut. A játék hangfájlt nem ír ki, a felismert szöveg és az NPC emlékei a böngésző helyi mentésében maradhatnak.
4. Menet közben a város órája jár. Ha messzire mész, a lakó veszélybe kerül vagy menüt nyitsz, a beszélgetés megszakad. A közös program, emlékezet és bizalom ugyanúgy működik, mint az E gombos szöveges módban.

### After Current • eredeti zene

A 96 másodperces, 48 ütemes, fisz-moll zenét a játék helyben állítja elő. A klub környékén és harcban változik a ritmus. Beszéd alatt halkul, felvételkor elnémul. U kapcsolja a zenét, M a teljes hangot. A helyi szerver [zeneoldalán](http://127.0.0.1:8799/music) külön lejátszható és sztereó WAV-ként letölthető. Ha másik portot kaptál, a konzolban megjelenő címet használd.

### Menekülés és elsősegély

A veszélybe került felnőttek több útvonal közül választanak, és előnyben részesítik a takarást. Az ápolók, segítőkész lakók és társak a sérülthöz siethetnek. A türkiz kereszt a segítőt jelöli. Az ellátáshoz el kell érnie a sérültet, és pár másodpercig mellette kell maradnia. A vérnyomok csak felnőtteknél láthatók, a K kikapcsolja őket.

### Fegyverpróba

A Graviton hátralöki az előtted állókat. A villámlánc legfeljebb négy közeli célpontot ér el. Az időzár négy másodpercre megállítja a hatókörén belüli karaktereket. A három eszköz közös töltési időt használ.

Nézz egy nyílt tér felé, és nyomd meg az Y-t. Legfeljebb három gyakorlódrón közelít feléd. Három érintés után a próba véget ér. Az utca közben él, a közelben lévők reagálnak a fegyverhasználatra. Bal kattintással támadsz. A lángszóró túlmelegedhet, a sokkolóbot rövid időre megbénítja a célpontot. A gránát pattog, majd 1,15 másodperc után robban. Kattintásonként egyet dobsz, 25 másodpercenként egy pótlódik a három darabos készletből. Jobb gombbal a puskát és a pisztolyt emeled célra.

### Mit tudnak rólad?

A szemtanúk saját emléket őriznek. Találkozáskor legfeljebb két lépésben továbbadhatják, kitől mit hallottak. A forrás és a bizalom mentés után is megmarad. Egy lakó a legutóbbi 14 eseményt és legfeljebb hat, a Qwen által feljegyzett beszélgetési emléket őrzi. E-vel beszélgetéskor láthatod az utolsó három eseményét. A lakók különböző vérmérsékletűek. Van, aki kétkedve fogadja a pletykát, van, aki hamarabb hazamenekül.

Kérhetsz bocsánatot, adhatsz vacsorát és naponta egyszer 10 kredittel támogathatod egy felnőtt lakó tervét. A cél 30 kredit, utána hat adaggal gyarapodik a piac készlete. Két bizalomponttól elsimíthatsz egy műszak miatti vitát, háromtól rákérdezhetsz a lakó titkára. A Qwen nélküli gombos lehetőségek is módosítják a kapcsolatokat.

Egy nap 4 perc 48 másodperc. Minden negyedik napon öregszenek a lakók. A rendszer a találkozásokat, a kapcsolatokat, a születést és az időskori halált egyszerűsítve szimulálja. A lakók emlékeznek a fenyegetésre, és gyászolják az elvesztett családtagokat. A játék a böngészőben külön menti a két módot. Ugyanazon a címen és porton visszatérve legfeljebb egy játéknap telik el a távollétedben.

A napirend, a piac, a kapcsolatok és az alapbeszélgetések a helyi szimulációból jönnek. Qwen 4-gyel magyarul írhatsz a lakóknak, akik elfogadhatnak vagy elutasíthatnak meghívásokat. A közelben beszélgető felnőttek időnként önállóan is programot szervezhetnek a modell segítségével. A játék legfeljebb 24 másodpercenként indít egy ilyen háttérkérést.

## Külön választható kampány • Utolsó adás

Egyjátékos, alapból belső nézetű cyberpunk akciódemó magyarul. Az öt negyedben a vállalat által ellopott emlékeket szerzed vissza. A Helix kitörölte Nara húgának, Lilinek és 213 másik embernek az emlékeit. A másolatokat egy konvoj szállítja. A négy befejezés közül a titkosított adáshoz három szövetséges, a Helix leleplezéséhez három bizonyíték kell. A célzott játékidő 10–15 perc, a beszélgetések és az újrapróbálkozások hosszától függően.

## Windows

1. A [ZIP-csomagot](https://github.com/szilagyi93/draum-test/archive/refs/heads/last-signal.zip) teljesen bontsd ki, például a `C:\AI\game` alá.
2. [Node.js 22 vagy frissebb](https://nodejs.org/) kell **Windowsra**. A hordozható node.exe a START.cmd mellé is betehető. Nincs npm install, WSL vagy Draum függőség.
3. Ha AI-val játszol, indítsd el a Qwen 4 modellt a Basaltban a 8080-as porton. A szerver a `http://127.0.0.1:8080/v1/models` listából a Qwen4 nevű modellt keresi. A súlyok nincsenek a csomagban. A régi 8731-es proxy nem szükséges.
4. A kibontott repóban nyisd meg a **last-signal** mappát, és kattints duplán a **START.cmd** fájlra. A játék alapcíme [127.0.0.1:8799](http://127.0.0.1:8799). Foglalt portnál a szerver szabad portot választ. A terminálban a PLASMA CITY sor mutatja a tényleges címet. A modell portja a BASALT_PORT környezeti változóval állítható. Hagyd nyitva a terminált. Leállítás Ctrl+C-vel.
5. A menü alján ellenőrizd a modell nevét. A sikeres modellfelismerés után Naránál próbáld ki a szabad szöveges párbeszédet. A küldetés akkor is indítható, ha nincs válasz. A fix nyitómondat a küldetésleírás része.

A korábbi Draum-projekt és a Blackout változat fájljai megmaradtak. Ehhez a demóhoz csak a last-signal mappa kell. Más rendszeren ugyanebben a mappában `node server.cjs`, majd nyisd meg a helyi címet.

## A kampány első perce

Menj oda a sárga jelhez, nyomj E-t, és kérdezd Narát a húgáról. A térképen a piros őr, a sárga célpont, a türkiz szövetséges vagy bénult ellenfél. A kapunál választhatsz tartós fejlesztést. Halál után az aktuális körzet indul újra. A főmenüben folytathatod a mentett kampányt.

| Billentyű | Művelet |
| --- | --- |
| J | Frakciók, hírnév, legutóbbi hírek |
| G / B | Futár védelme / a banda ajánlatának elfogadása a helyszínen |
| WASD, Shift | Mozgás, futás |
| Egér, jobb / bal gomb | Nézet, jobb gombot nyomva tartva irányzékba emelés / bal gombbal tüzelés |
| V | Váltás belső (FPS) és váll fölötti (TPS) nézet között |
| Bal és jobb nyíl | Fordulás egérzár nélkül |
| Szóköz | Ugrás, feljutás a ládákra és a lépcsős kilátókra |
| X | Kitérés a mozgás irányába, három másodpercenként |
| 1 / 2 | VX–7 puska / S–10 hangtompítós pisztoly |
| Tab | Körzettérkép, jelmagyarázat és megtalált nyom |
| C vagy bal Ctrl | Lopakodás, alacsony fedezék |
| F | Csendes kiiktatás közelről, ha az őr nem figyel vagy bénult |
| Q, H, R | EMP, gyógyítás, újratöltés |
| E | Beszélgetés, terminál, kijárat |
| T | Rádió az első beszélgetés után |
| P, M | Szünet és súgó, hang |

A főutcáról körzetenként három helyen is lefordulhatsz. A két oldalsó utcán az S jelű szervizkapuval kihagyhatod az első terminált. A zöld + orvosi ládát, a sárga ◆ bizonyítékot jelöl. Az E gombbal használhatod őket. A hangtompítós pisztoly öt méteren belül riasztja az őröket, és a távolabbi, gyanútlan őrt egy találattal leterítheti.

Az Üvegkertben és az Archívumban maradj a türkiz zónában, amíg az átvitel befejeződik. A Rozsdatelepen a második töltet után rögtön indulj a kapuhoz. Az Őr pajzsát a generátor kiiktatásával törheted át. A vörös körből azonnal fuss ki.

## AI és ellenőrzés

Az öt összekötő magyarul válaszol a helyi Qwen 4 modellen keresztül. A szerver a szerepet, a küldetés fázisát, a szövetségesek nevét, a legutóbbi nyolc üzenetet és az új szöveget küldi a helyi modellnek. A modell megkapja a közeli őrök számát, a játékos állapotát és a korábbi körzetekből továbbadott hírnevet is. A bizalom, a riadó és a beszélgetés az adott játékban újrapróbálkozáskor is megmarad. A böngésző helyi mentése lapfrissítés után is megőrzi a fontos emlékeket.

Kérj kíséretet vagy írj saját kérést. Ha a társ elfogadja, követ és hat másodpercenként lebéníthat egy riasztott őrt. T-vel rádión szólhatsz neki, hogy várjon. Körzetenként egyszer 16 másodperces elterelést is kérhetsz. A lövés megszakítja. Fenyegetésre az NPC riaszthatja a közeli őröket. Bocsánatkéréssel újra elnyerheted a bizalmát, de a riasztott őrök tovább keresnek. A Qwen dönt az akcióról, a játék ellenőrzi és hajtja végre. A szabad szöveges válasz önmagában nem vált ki akciót. Az őrök mozgása és harca helyi játékszabályokon alapul. Nincs mikrofonos mód.

A `last-signal` mappában a `node test.cjs` tesztjátékos bemenetekkel végigmegy mind az öt körzeten támogatással és anélkül. Ellenőrzi a halált, az újrakezdést, a rejtvény időtúllépését, a renderelést és a modellválasz kezelését. A teszt nem kér élő modellválaszt. A képen a játék szoftveres 3D-renderelője által rajzolt képkocka látható, a böngészős kezelőfelület nélkül, csökkentett színmélységgel.

## Plazmagolyók és utcai piac

A lövedékek a csőtől indulnak, repülés közben esnek, az első eltalált akadályon vagy ellenfélen szikráznak. Az őrök piros, a társak zöld bénító, a játékos türkiz vagy arany lövedéket használnak. A rózsaszín a megerősített lövés. FPS-ben a VX–7 piros pontja, illetve az S–10 első irányzékának felső széle mutatja a célpontot 14 méteren. Távolabb számolj a lövedék esésével. Csak TPS-ben van célrásegítés. A célkereszt közelében lévő őr pillanatnyi helyére rásegít a célzás, a már kilőtt golyó nem követi. Mozgó célpontnál célozz elé, piros lövés elől X-szel térj ki.

A járókelők megriadnak a lövésektől és a becsapódásoktól. A térképen dollárjel mutatja a körzeti kereskedőt. Menj oda és nyomj E-t. Az egységár 40 kredit. A Qwen 4 magyar nyelvű alku során 20 kreditig engedhet. Külön gombbal vehetsz gyógycsomagot vagy 12 lövésre +18 sebzést. A kereskedés offline is elérhető alapáron. Kezdőtőke 60 kredit, egy őr kiiktatása 5, egy bizonyíték felvétele 35 kreditet ér.

## Living District • A gyógyszerszállítmány

Minden körzet első keresztutcájában egy futár és a Varrat találkozik. A Ködpiacon indulás után menj az első kereszteződésig, majd jobbra. A térképen a türkiz F mutatja a futárt. Menj 4,5 méteren belülre, amíg az esemény aktív. G-vel a futár mellé állhatsz, B-vel elfogadhatod a banda ajánlatát. Ha távol maradsz, a futár járőrt hívhat, menekülhet vagy időt nyerhet. A Qwen eseményenként legfeljebb egy rövid kérést kap. Hiányzó modell vagy késő válasz esetén a helyi szabályok döntenek. A J panel jelzi a döntés forrását.

- Az Ellenállás +2 hírnévtől egy extra gyógycsomagot ad a körzet kezdetén.
- A Piac pozitív pontonként 5 kreditet enged az alapárból, 20 kreditig.
- A Városőrség pozitív hírnévnél a lezárt esemény után egy közeli riasztott őrt bénító lövedékkel célozhat meg.
- A Varrat +2 ponttól 12 másodpercig zavarja az őröket a bevetés elején. A lövés megszakítja.
- A Helix negatív pontonként egy méterrel messzebbről észlel normál mozgáskor.

A játék automatikusan a böngésző localStorage tárhelyére ment. A Folytatás ugyanabban a böngészőprofilban és ugyanazon a címen, azonos porton működik. A körzetet az elejétől játszod újra. A kapcsolatok, lezárt döntések, kreditek, fejlesztések, bizonyítékok, alkuk, összekötőnként az utolsó nyolc és kereskedőnként hat chatüzenet megmarad. A játékállás nincs GitHubra feltöltve. Az Új játék megerősítés után felülírja a mentést. Az oldaladatok törlése a mentést is törli.
