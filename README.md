# Plasma City — Blackout

Külső nézetes 3D-s cyberpunk küldetés a meglévő Draum-városban. A szabad barangolás megmarad. A visszaszámlálás csak a jel aktiválásakor indul.

## Indítás WSL-ben

A gépre telepített Draum CLI és Node.js 22 szükséges. A modell súlyait a repó nem tartalmazza.

1. Indítsd el a Qwen4-35B-A3B modellt a helyi Basalt szerveren. A http://127.0.0.1:8080/v1/models listában a név tartalmazza a Qwen4 azonosítót.
2. A projekt gyökerében futtasd a `make qwen4` parancsot. Ha a 8731-es porton már fut a kompatibilis helyi proxy, ezt hagyd ki. A verziózott híd csak helyi HTTP eredetet fogad el.
3. Másik terminálban futtasd a `curl http://127.0.0.1:8731/health` parancsot. Ellenőrizd az ok és model mezőket, majd `make dev`. Nyisd meg a http://127.0.0.1:3090 címet.
4. F-fel kezdeményezhetsz szöveges beszélgetést. A tesztmódot a böngésző plasmaMockLlm beállítása kapcsolja be. A régi hangszolgáltatás külön helyi .tools telepítést igényel, a szöveges játékhoz nem kell.

## A bevetés

WASD és egér, Shift futás, Space ugrás. Menj előre hét métert, a türkiz jelnél nyomj E-t. 95 másodperced és három életed van. Előbb a keleti, majd a nyugati relénél tartsd lenyomva az E-t 1,6 másodpercig. Kerüld a piros köröket, vagy R-rel bénítsd meg a drónokat 3,5 másodpercre. Az EMP kilenc másodperc alatt töltődik újra.

Kérdezd Marlow-t és Sable-t a drónkódról. Ha az NPC válaszában elárulja a saját kódját, az adott őr végleg kikapcsol erre a bevetésre. A beszélgetés alatt a küldetés órája áll. Modell nélkül is végig lehet jutni az EMP-vel. Középen E-vel visszaadhatod az emlékeket, X-szel törölheted az archívumot. Az eredmény után R új bevetést készít elő.

## Ellenőrzés

`draum check`, majd `draum playtest`. A Blackout teszt az NPC-válaszokat közvetlenül szimulálja. Az élő modell külön ellenőrzéséhez beszélj Marlow-val bevetés közben, és figyeld a kódszámlálót és az O panelt.
