// Included from Foundry.cpp. All coordinates in the authored mesh data are centimetres.
void AFoundryRunner::Sculpt(UStaticMeshComponent* Proxy,int PartId,int Variant,int Cloth,int Accent,int SkinTone,float ScaleFactor){
    Proxy->SetVisibility(false);
    auto* Surface=NewObject<UProceduralMeshComponent>(Stage);
    Surface->SetupAttachment(Proxy);
    Surface->SetAbsolute(false,false,true);
    Surface->SetRelativeScale3D(V(ScaleFactor));
    Surface->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Surface->SetCastShadow(false);
    const int Palette[]={Cloth,0x151822,0x596378,Accent,SkinTone,Variant%2?0x351B33:0x151320};
    auto Geometry=ZeroArt::sculpt(PartId,Variant);
    for(int Layer=0;Layer<6;Layer++){
        TArray<V> Vertices,Normals;
        TArray<int32> Indices;
        TArray<FVector2D> UV;
        TArray<FColor> Colors;
        TArray<FProcMeshTangent> Tangents;
        for(const auto& Patch:Geometry) if(Patch.surface==Layer){
            for(const auto& Tri:Patch.faces){
                V A(Tri.a.x,Tri.a.y,Tri.a.z), B(Tri.b.x,Tri.b.y,Tri.b.z), C(Tri.c.x,Tri.c.y,Tri.c.z);
                V Normal=V::CrossProduct(B-A,C-A).GetSafeNormal();
                int BaseIndex=Vertices.Num();
                for(V P:{A,B,C}){
                    Vertices.Add(P); Normals.Add(Normal); UV.Add(FVector2D(P.X+P.Y,P.Z)*.02);
                }
                Indices.Add(BaseIndex); Indices.Add(BaseIndex+2); Indices.Add(BaseIndex+1);
            }
        }
        if(!Vertices.Num()) continue;
        Surface->CreateMeshSection(Layer,Vertices,Indices,Normals,UV,Colors,Tangents,false);
        Surface->SetMaterial(Layer,Mat(Palette[Layer],Layer==3?2:Layer==2?1:0));
        if(Layer==3) ZeroGlow.Add({TWeakObjectPtr<UProceduralMeshComponent>(Surface),Accent,false});
    }
    Surface->RegisterComponent();
}
void AFoundryRunner::Dress(FStreetTarget& Unit,int Variant,int Cloth,int Accent){
    for(int Id=0;Id<16;Id++){
        auto* Proxy=Unit.Pieces[Id];
        if(Id==2){ Proxy->SetVisibility(false); continue; }
        Sculpt(Proxy,Id,Variant,Cloth,Accent,Unit.Skin,Unit.Kind==2?1.32f:1.f);
    }
    if(Unit.Kind==0){
        for(int Id:{16,17}) Unit.Pieces[Id]->SetVisibility(false);
    }else{
        auto* Weapon=Unit.Pieces[17];
        auto Fitting=[&](V At,V Size,int C,int Finish){
            auto* Bit=Piece(Stage->GetRootComponent(),Weapon->GetComponentLocation()+At,Size,C,Finish);
            Bit->AttachToComponent(Weapon,FAttachmentTransformRules::KeepWorldTransform);
        };
        Fitting(V(28,0,1),V(Unit.Sniper?50:23,6,6),Ink,1);
        Fitting(V(4,0,11),V(21,8,7),Steel,1);
        Fitting(V(15,0,11),V(2,7,6),Unit.Sniper?Lilac:Accent,3);
        Fitting(V(0,0,-12),V(10,6,17),Ink,1);
    }
}

void AFoundryRunner::BuildZero(){
    auto* RootNode=Stage->GetRootComponent();
    auto Wall=[&](V At,V Size,int C,FRotator Tilt=FRotator::ZeroRotator){
        return Piece(RootNode,At,Size,C,1,true,Tilt);
    };
    auto Breakable=[&](V At,V Size,int C,bool Pane=false,bool Gas=false){
        auto& Unit=Props.AddDefaulted_GetRef();
        Unit.Part=Wall(At,Size,C);
        Unit.Glass=Pane;
        Unit.Fuel=Gas;
        Unit.State.life=Pane?14:Gas?35:49;
    };
    auto Label=[&](V At,float Yaw,const TCHAR* Caption,int C,float Size){
        auto* Word=NewObject<UTextRenderComponent>(Stage);
        Word->SetupAttachment(RootNode);
        Word->SetHorizontalAlignment(EHTA_Center);
        Word->SetText(FText::FromString(Caption));
        Word->SetTextRenderColor(ClubRGB(C));
        Word->SetWorldSize(Size);
        Word->SetRelativeLocationAndRotation(At,FRotator(0,Yaw,0));
        Word->RegisterComponent();
        Signs.Add(Word);
    };
    auto LampAt=[&](V At,int C,float Power){
        auto* Bulb=NewObject<UPointLightComponent>(Stage);
        Bulb->SetupAttachment(RootNode);
        Bulb->SetRelativeLocation(At);
        Bulb->SetLightColor(Tint(C)); Bulb->SetIntensity(Power);
        Bulb->SetAttenuationRadius(1150); Bulb->SetCastShadows(false);
        Bulb->RegisterComponent();
        auto* Lens=Piece(RootNode,At+V(0,0,45),V(70,36,19),C,3,true);
        Lamps.Add({Bulb,Lens,0,false});
    };
    Wall(V(0,0,-28),V(4200,3200,56),0x212433);
    Wall(V(-2070,0,1020),V(60,3200,2100),Ink);
    for(int X=-1900;X<2100;X+=200){
        Trim(V(X,0,1),V(110,6,1),0xCAAC79,1);
        for(int S:{-1,1}){
            Trim(V(X,S*407,1),V(196,10,1),0x8795A3,1);
            Trim(V(X,S*472,2),V(194,24,3),Steel,1);
            for(int K=-4;K<=4;K++) Trim(V(X+K*21,S*472,4),V(6,23,2),Ink);
        }
    }
    for(int X:{-1200,1370}) for(int J=-4;J<=4;J++)
        Trim(V(X,J*85,2),V(245,37,2),0x9DA6B3,1);
    // Open-air market beneath two walkable tenements.
    for(int S:{-1,1}){
        int Dye=S<0?0x00EBDD:0xFF3569;
        float Yaw=S<0?90.f:-90.f;
        Wall(V(0,S*1570,1220),V(4200,60,2500),0x191B32);
        Wall(V(-1100,S*1170,181),V(1080,490,36),Steel,FRotator(21.8,0,0));
        Wall(V(620,S*1180,382),V(2360,720,36),0x303853);
        for(int K=0;K<12;K++) Trim(V(-1620+K*88,S*1170,14+K*35),V(9,462,4),Dye,2);
        Trim(V(620,S*815,382),V(2360,12,16),Dye,2);
        for(int J=0;J<3;J++){
            int X=-150+J*765;
            Wall(V(X-374,S*1180,182),V(27,718,364),Steel);
            Wall(V(X-374,S*1250,605),V(27,540,410),Ink);
            Wall(V(X,S*1240,827),V(765,608,40),0x272334);
            // Keep a full-height public entrance alongside two rows of shutters.
            for(int K=0;K<4;K++) for(int N=0;N<3;N++){
                Breakable(V(X-295+K*130,S*840,55+N*110),V(128,12,108),N==1?0x306771:0x314359,N==1);
                Breakable(V(X-295+K*130,S*1020,455+N*110),V(128,13,108),N==1?0x3B496E:0x292840,N==1);
            }
            Trim(V(X,S*796,343),V(730,56,66),Ink);
            Trim(V(X,S*764,312),V(730,5,5),Dye,3);
            Label(V(X,S*760,322),Yaw,J==0?(S<0?TEXT("KAI   /   RAMEN"):TEXT("KIOSK   24H")):
                J==1?(S<0?TEXT("BODY SHOP"):TEXT("SYNTH   BAR")):(S<0?TEXT("VINYL  99"):TEXT("CLINIC")),Dye,48);
            Label(V(X,S*1000,722),Yaw,J==0?TEXT("A 01"):J==1?TEXT("A 02"):TEXT("A 03"),0xFFBD74,52);
            // Bar, shelves, breakable stock, upstairs beds and lights.
            Breakable(V(X-90,S*1280,52),V(394,90,104),0x684039);
            for(int K=-3;K<=3;K++) Breakable(V(X-90+K*49,S*1280,124),V(14,15,38),K%2?Dye:Amber,true);
            for(int K=0;K<4;K++) Trim(V(X,S*1510,85+K*54),V(530,51,9),Silver,1);
            Breakable(V(X-130,S*1360,431),V(289,180,61),0x695169);
            Breakable(V(X-237,S*1360,473),V(58,125,22),Silver);
            Trim(V(X,S*1480,675),V(470,15,7),Dye,2);
            LampAt(V(X,S*1120,268),0xFFB88A,10000);
            LampAt(V(X,S*1310,719),Dye,11800);
            LampAt(V(X,S*482,462),Dye,19600);
            if(J!=1) Breakable(V(X+70,S*662,63),V(78,78,126),Amber,false,true);
            auto* Lantern=Piece(RootNode,V(X-252,S*691,264),V(51,51,73),Ink);
            Sculpt(Lantern,19,0,0xC64135,Amber,0,1);
            Trim(V(X-252,S*691,326),V(5,5,62),Ink);
        }
        // Layered skyline, maintenance galleries and staggered window banks.
        for(int J=0;J<10;J++){
            int X=-1880+J*420;
            int HeightCm=3060+((J*937+S*310+5000)%2800);
            Trim(V(X,S*1840,HeightCm*.5),V(412,580,HeightCm),J%2?0x23233A:0x111526);
            for(int K=0;K<14;K++){
                int Z=950+K*146;
                Trim(V(X,S*1500,Z),V(415,110,15),Steel,1);
                for(int N=-2;N<=2;N++) if((J*17+K*5+N+5)%4)
                    Trim(V(X+N*73,S*1450,Z+68),V(54,10,74),(K+J+N)%3?0xF9A05F:Dye,2);
            }
            Trim(V(X-185,S*1395,1740),V(18,44,1620),J%3?Steel:Dye,J%3?1:2);
        }
        Wall(V(-903,S*728,149),V(56,58,298),Steel);
        Trim(V(-935,S*728,156),V(9,22,259),Dye,3);
        LampAt(V(-1230,S*642,380),0xA7D4FF,15700);
        for(int K=0;K<7;K++) Trim(V(-1980+K*220,S*1521,960),V(112,16,827),Dye,2);
    }
    // Suspended rail viaduct and illuminated gateway over the boulevard.
    for(int X:{520,1935}){
        Trim(V(X,0,991),V(200,3020,85),Steel,1);
        Trim(V(X-104,0,963),V(6,3000,10),Amber,3);
        for(int K=-6;K<=6;K++) Trim(V(X-106,K*219,1040),V(9,251,13),Silver,1,FRotator(0,0,K%2?28:-28));
    }
    Trim(V(1840,0,749),V(92,1510,272),Ink);
    Trim(V(1785,0,607),V(12,1500,9),Aqua,3);
    Label(V(1780,0,723),180,TEXT("D I S T R I C T    0"),0xBFFFFA,131);
    Label(V(1779,0,643),180,TEXT("NIGHT MARKET    /    CARGO 77   >>"),Amber,45);
    LampAt(V(1700,0,535),0x97BFFF,18000);
    for(int J=0;J<4;J++){
        auto* Cab=Piece(RootNode,V(0,0,1440+J*166),V(1),Ink);
        Sculpt(Cab,18,0,J%2?0x942C44:0xE08C29,J%2?Rose:Aqua,0,1);
        SkyTraffic.Add(Cab);
    }
    for(int J=0;J<145;J++) RainLines.Add(Piece(RootNode,V(0,0,1900),V(.7,.7,38+J%32),0x7094A6,1,false,FRotator(8,0,0)));

    for(int I=0;I<12;I++){
        auto& Ped=Locals.AddDefaulted_GetRef();
        int S=I%2?1:-1;
        int Lane=I/2;
        double Y=S*(Lane<4?512+Lane*34:919+52*(Lane-4));
        double Z=Lane<4?3:403;
        Ped.StopA=V(Lane<4?-1770:-430,Y,Z);
        Ped.StopB=V(1680,Y,Z);
        Ped.Reverse=(I%3)==0;
        Ped.Phase=I*1.72f;
        auto& Rig=Ped.Rig;
        Rig.Pos=Ped.StopA+(Ped.StopB-Ped.StopA)*(((I*37+21)%100)*.01);
        Rig.Skin=I%3?0xC68961:0x754731;
        const int Fabric[]={0xE98C26,0x235775,0x97325F,0x679259,0x6C54B0};
        for(int Id=0;Id<18;Id++){
            auto* Joint=Piece(RootNode,Rig.Pos,V(1),Ink);
            Joint->SetVisibility(false);
            Rig.Pieces.Add(Joint);
        }
        Dress(Rig,3+I%3,Fabric[I%5],I%2?Aqua:Amber);
    }
}
void AFoundryRunner::StepZero(float Dt){
    CityTime+=Dt;
    V Here=GetActorLocation();
    for(int I=0;I<SkyTraffic.Num();I++){
        int S=I%2?-1:1;
        double X=FMath::Fmod(double(CityTime)*(885+114*I)+I*2447,9700.)-3100;
        SkyTraffic[I]->SetWorldLocationAndRotation(V(S>0?X:3500-X,S*(380+I*165),1440+I*166+35*FMath::Sin(CityTime+I)),
            FRotator(0,S>0?0:180,5*FMath::Sin(CityTime*2+I)));
    }
    for(int I=0;I<RainLines.Num();I++){
        double Z=FMath::Fmod(CityTime*1460.+I*743.,1240.);
        RainLines[I]->SetWorldLocation(V((I*347)%4110-2090+Z*.13,(I*241)%1550-775,1240-Z));
    }
    Witnesses=0; Nearby=-1;
    double Nearest=215;
    FriendlyCD-=Dt; Greeting-=Dt; SirenWait-=Dt;
    FCollisionQueryParams Query(NAME_None,false,this);
    for(int I=0;I<Locals.Num();I++){
        auto& Ped=Locals[I];
        auto& Rig=Ped.Rig;
        double Gap=V::Dist(Here,Rig.Pos+V(0,0,90));
        Ped.Panic=FMath::Max(0.f,Ped.Panic-Dt);
        Ped.Rest-=Dt;
        V Face=Rig.Pos+V(0,0,161);
        FHitResult Barrier;
        bool Sees=Gap<1260 && !GetWorld()->LineTraceSingleByChannel(Barrier,Face,Eyes->GetComponentLocation(),ECC_Pawn,Query);
        if(Sees && (NoiseTime>.75f || Cutting)){
            Ped.Panic=7;
            Ped.Reverse=Rig.Pos.X<Here.X;
            ++Witnesses;
        }
        if(Sees && Gap<Nearest && Ped.Panic<=0){
            Nearest=Gap; Nearby=I;
            if(FriendlyCD<=0){ FriendlyCD=9; Greeting=2.7f; Tone(440,.13f,.11f); }
        }
        bool Flee=Ped.Panic>0;
        V Delta=(Ped.Reverse?Ped.StopA:Ped.StopB)-Rig.Pos;
        if(Delta.Size2D()<8 && !Flee && Ped.Rest<=0){ Ped.Reverse=!Ped.Reverse; Ped.Rest=2+I%4; }
        bool Walk=Delta.Size2D()>8 && (Flee || (Ped.Rest<=0 && (!Sees || Gap>160)));
        V Forward=Walk?Delta.GetSafeNormal2D():Sees?(Here-Rig.Pos).GetSafeNormal2D():V(0,I%2?1:-1,0);
        if(Forward.IsNearlyZero()) Forward=V::ForwardVector;
        V Across=V::CrossProduct(V::UpVector,Forward);
        if(Walk) Rig.Pos+=Forward*FMath::Min(Delta.Size2D(),double(Dt)*(Flee?478:91+I*4));
        Ped.Phase+=Dt*(Walk?(Flee?14:7):2);
        double Swing=Walk?FMath::Sin(Ped.Phase)*(Flee?31:18):0;
        double Bob=Walk?FMath::Abs(FMath::Cos(Ped.Phase))*4:1.6*FMath::Sin(Ped.Phase);
        double Bend=Flee?(Walk?9:32):0;
        auto Pose=[&](int Id,double X,double Y,double Z,double Tilt=0){
            Rig.Pieces[Id]->SetWorldLocationAndRotation(Rig.Pos+Forward*X+Across*Y+V(0,0,Z),
                FRotator(Tilt,Forward.Rotation().Yaw,0));
        };
        Pose(0,Bend*.44,0,113+Bob-Bend,-Bend*.55);
        Pose(1,3+Bend,0,165+Bob-Bend,-Bend*.35);
        Pose(3,0,0,84+Bob-Bend);
        for(int S:{-1,1}){
            int J=S<0?4:10;
            double Step=S*Swing, Lift=Walk?FMath::Max(0.,S*FMath::Cos(Ped.Phase))*(Flee?23:11):0;
            Pose(J,Step*.31+Lift*.55+Bend*.52,S*13,64+Lift*.5-Bend*.5,Step+Bend);
            Pose(J+1,Step*.82-Lift*.15,S*13,29+Lift*.75,Step-Lift-Bend);
            Pose(J+2,Step+6,S*13,10+Lift,Step*.18);
            Pose(J+3,-Step*.43+Bend*.45,S*30,121+Bob-Bend,-Step);
            bool WaveHand=!Walk && !Flee && Gap<215 && S==1 && Greeting>0;
            Pose(J+4,WaveHand?18:7-Step+Bend*.5,S*31,WaveHand?146+7*FMath::Sin(CityTime*11):91+Bob-Bend+(Flee?16:0),WaveHand?158:19-Step+(Flee?39:0));
            Pose(J+5,Bend*.45,S*28,138+Bob-Bend);
        }
    }
    if(Witnesses) Dispatch.report();
    if(Dispatch.step(Dt)) PatrolPending=true;
    if(Dispatch.alarm>0 && SirenWait<=0){
        SirenWait=.75f;
        Tone(int(CityTime*1.33f)%2?495.f:663.f,.48f,.12f);
    }
}
