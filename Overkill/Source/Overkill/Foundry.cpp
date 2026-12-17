#include "Foundry.h"
#include "Components/SpotLightComponent.h"
#include "Misc/ConfigCacheIni.h"
#include "Materials/Material.h"
#include "Components/AudioComponent.h"
#include "Components/SceneComponent.h"
#include "Engine/HitResult.h"
#include "InputCoreTypes.h"
#include "CollisionShape.h"
#include "CollisionQueryParams.h"
#include "Camera/CameraComponent.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/CapsuleComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/TextRenderComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerStart.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Modules/ModuleManager.h"
#include "Sound/SoundWaveProcedural.h"
#include "Sound/SoundWave.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, Overkill, "Overkill");
namespace {
using V=FVector;
constexpr int Aqua=0x16EBEB, Rose=0xFF174E, Amber=0xFF8A16, Lilac=0xAC47FF;
constexpr int Steel=0x34354C, Ink=0x16162A, Silver=0x9CA8B9, Wine=0xA1071B;
FColor ClubRGB(int C) { return FColor((C>>16)&255,(C>>8)&255,C&255); }
FLinearColor Tint(int C) { return FLinearColor::FromSRGBColor(ClubRGB(C)); }
const TCHAR* Names[]={TEXT("SPLAT-36"),TEXT("INFERNO"),TEXT("BREACH"),TEXT("PRISM"),TEXT("FRAG"),TEXT("HAILSTORM"),TEXT("TRIPWIRE"),TEXT("LONGBOW"),TEXT("ARC"),TEXT("FROST"),TEXT("REAPER"),TEXT("WASP"),TEXT("BLACKOUT"),TEXT("SINGULARITY"),TEXT("RAZOR"),TEXT("NEEDLE"),TEXT("CYCLONE"),TEXT("HELLFIRE"),TEXT("TRIDENT"),TEXT("JUDGEMENT"),TEXT("M-8   /   SERVICE")};
const TCHAR* Descriptions[]={TEXT("Festékgolyó"),TEXT("Lángszóró · utóégés"),TEXT("Duplacsövű sörétes"),TEXT("Folyamatos lézer"),TEXT("Pattanó kézigránát"),TEXT("Aknavető · magas ív"),TEXT("Tapadó közelségi akna"),TEXT("Átütő sínágyú"),TEXT("Láncvillám"),TEXT("Fagyasztó sorozat"),TEXT("Életerőt szív"),TEXT("Célkövető rakéta"),TEXT("EMP · területi bénítás"),TEXT("Gravitációs behúzás"),TEXT("Pattogó korong"),TEXT("Precíziós fejlövés"),TEXT("Hatcsövű gépágyú"),TEXT("Gyújtósörét"),TEXT("Háromágú sortűz"),TEXT("Nehéz robbanótöltet"),TEXT("Pisztoly")};
enum { Hostile=Night::Count, Fleck, RayFX, Armed, Drop, ShellRound };
enum { ForwardKey, BackKey, LeftKey, RightKey, RunKey, JumpKey, DashKey, FireKey, AimKey, ReloadKey, LightKey, BankKey, PrevKey, NextKey, LeanLeftKey, LeanRightKey, BindCount };
const TCHAR* Labels[]={TEXT("Előre"),TEXT("Hátra"),TEXT("Balra"),TEXT("Jobbra"),TEXT("Futás"),TEXT("Ugrás"),TEXT("Kitérés"),TEXT("Tüzelés"),TEXT("Célzás"),TEXT("Újratöltés"),TEXT("Lámpa"),TEXT("Fegyvercsoport"),TEXT("Előző fegyver"),TEXT("Következő fegyver"),TEXT("Balra kihajol"),TEXT("Jobbra kihajol")};
TArray<FKey> Defaults(){
    return {EKeys::W,EKeys::S,EKeys::A,EKeys::D,EKeys::LeftShift,EKeys::SpaceBar,EKeys::X,EKeys::LeftMouseButton,EKeys::RightMouseButton,EKeys::R,EKeys::F,EKeys::B,EKeys::MouseScrollDown,EKeys::MouseScrollUp,EKeys::Q,EKeys::E};
}
const FKey Digits[]={EKeys::One,EKeys::Two,EKeys::Three,EKeys::Four,EKeys::Five,EKeys::Six,EKeys::Seven,EKeys::Eight,EKeys::Nine,EKeys::Zero};
}
AFoundryMode::AFoundryMode(){
    DefaultPawnClass=AFoundryRunner::StaticClass();
    HUDClass=AFoundryHud::StaticClass();
}
AActor* AFoundryMode::ChoosePlayerStart_Implementation(AController* Player){
    return GetWorld()->SpawnActor<APlayerStart>(FVector(-1670,0,110),FRotator::ZeroRotator);
}
AFoundryRunner::AFoundryRunner(){
    PrimaryActorTick.bCanEverTick=true;
    Eyes=CreateDefaultSubobject<UCameraComponent>(TEXT("Eyes"));
    Eyes->SetupAttachment(GetCapsuleComponent());
    Eyes->SetRelativeLocation(V(0,0,66));
    Eyes->bUsePawnControlRotation=false;
    Eyes->FieldOfView=94;
    Grip=CreateDefaultSubobject<USceneComponent>(TEXT("Grip"));
    Grip->SetupAttachment(Eyes);
    Grip->SetRelativeLocation(V(12,18,-16));
    Muzzle=CreateDefaultSubobject<UPointLightComponent>(TEXT("Muzzle"));
    Muzzle->SetupAttachment(Grip);
    Muzzle->SetRelativeLocation(V(78,0,0));
    Muzzle->SetCastShadows(false);
    Muzzle->SetAttenuationRadius(320);
    Muzzle->SetIntensity(0);
    Torch=CreateDefaultSubobject<USpotLightComponent>(TEXT("Torch"));
    Torch->SetupAttachment(Eyes);
    Torch->SetRelativeLocation(V(18,-12,1));
    Torch->SetInnerConeAngle(12);
    Torch->SetOuterConeAngle(29);
    Torch->SetAttenuationRadius(2700);
    Torch->SetIntensity(72000);
    Torch->SetCastShadows(true);
    Torch->SetVisibility(false);
    GetCharacterMovement()->JumpZVelocity=570;
    GetCharacterMovement()->AirControl=.72f;
    GetCharacterMovement()->MaxWalkSpeed=720;
    JumpMaxCount=2;
}
UMaterialInterface* AFoundryRunner::Mat(int32 Color,int32 Style){
    int64 Key=int64(Style)*0x1000000+Color;
    if(auto* Cached=Paint.Find(Key)) return Cached->Get();
    auto* MI=UMaterialInstanceDynamic::Create(Bases[Style],this);
    MI->SetVectorParameterValue(TEXT("Tint"),Tint(Color));
    Paint.Add(Key,MI);
    return MI;
}
UStaticMeshComponent* AFoundryRunner::Piece(USceneComponent* Parent,V P,V Size,int32 Color,int32 Style,bool Solid,FRotator Rot,bool Round){
    auto* Part=NewObject<UStaticMeshComponent>(Parent->GetOwner());
    Part->SetupAttachment(Parent);
    Part->SetMobility(EComponentMobility::Movable);
    Part->SetStaticMesh(Round?Ball.Get():Cube.Get());
    // Style 4 is independent fluorescent pigment.
    bool Powered=Style==2 || Style==3;
    bool Off=Powered && Black[Night::Sector(Parent->GetComponentTransform().TransformPosition(P).X)];
    Part->SetMaterial(0,Off?Mat(Ink,0):Mat(Color,Style==4?2:Style));
    if(Powered) Neons.Add({TWeakObjectPtr<UStaticMeshComponent>(Part),Color,Style,Off});
    Part->SetCollisionEnabled(Solid?ECollisionEnabled::QueryAndPhysics:ECollisionEnabled::NoCollision);
    Part->SetCollisionResponseToAllChannels(ECR_Block);
    Part->SetGenerateOverlapEvents(false);
    Part->SetCastShadow(false);
    Part->SetRelativeTransform(FTransform(Rot,P,Size/100.0));
    Part->RegisterComponent();
    return Part;
}
void AFoundryRunner::Trim(V P,V Size,int32 Color,int32 Style,FRotator Rot){
    auto*& Group=Batches.FindOrAdd(int64(Style+Night::Sector(P.X)*8)*0x1000000+Color);
    if(!Group){
        Group=NewObject<UInstancedStaticMeshComponent>(Stage);
        Group->SetupAttachment(Stage->GetRootComponent());
        Group->SetStaticMesh(Cube);
        Group->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Group->SetCastShadow(false);
        Group->SetMaterial(0,Mat(Color,Style));
        if(Style>=2) Neons.Add({TWeakObjectPtr<UStaticMeshComponent>(Group),Color,Style,false});
        Group->RegisterComponent();
    }
    Group->AddInstance(FTransform(Rot,P,Size/100.0));
}
void AFoundryRunner::BeginPlay(){
    Super::BeginPlay();
    Preferences(false);
    Cube=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
    Ball=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Sphere.Sphere"));
    for(auto N:{TEXT("Shell"),TEXT("Wet"),TEXT("Tube"),TEXT("Core")}){
        auto* Base=LoadObject<UMaterialInterface>(nullptr,*FString::Printf(TEXT("/Game/Club/%s.%s"),N,N));
        if(!Base) Base=UMaterial::GetDefaultMaterial(MD_Surface);
        Bases.Add(Base);
    }
    Stage=GetWorld()->SpawnActor<AActor>();
    auto* Root=NewObject<USceneComponent>(Stage);
    Stage->SetRootComponent(Root);
    Root->RegisterComponent();
    Build();
    Equip();
    if(auto* PC=Cast<APlayerController>(GetController())){
        PC->SetInputMode(FInputModeGameOnly());
        PC->bShowMouseCursor=false;
    }
}
void AFoundryRunner::Build(){
    auto* R=Stage->GetRootComponent();
    auto Block=[&](V P,V D,int C,FRotator A=FRotator::ZeroRotator){return Piece(R,P,D,C,1,true,A);};
    auto Sign=[&](V P,const TCHAR* Word,int C,float Size,float Yaw=180){
        auto* S=NewObject<UTextRenderComponent>(Stage);
        S->SetupAttachment(R);
        Signs.Add(S);
        S->SetHorizontalAlignment(EHTA_Center);
        S->SetText(FText::FromString(Word));
        S->SetWorldSize(Size);
        S->SetTextRenderColor(ClubRGB(C));
        S->SetRelativeLocationAndRotation(P,FRotator(0,Yaw,0));
        S->RegisterComponent();
    };
    auto Light=[&](V P,int C,float Power,float Radius){
        auto* L=NewObject<UPointLightComponent>(Stage);
        L->SetupAttachment(R);
        L->SetRelativeLocation(P);
        L->SetLightColor(Tint(C));
        L->SetIntensity(Power*1.35f);
        L->SetAttenuationRadius(Radius);
        L->SetCastShadows(false);
        L->RegisterComponent();
        auto* Lens=Block(P+V(0,0,49),V(57,57,24),C);
        Lens->SetMaterial(0,Mat(C,3));
        Lens->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
        Lens->SetCollisionResponseToAllChannels(ECR_Ignore);
        Lens->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);
        Lamps.Add({L,Lens,Night::Sector(P.X),false});
    };
    auto Panel=[&](V P,V D,int C,bool Fuel=false){
        auto& A=Props.AddDefaulted_GetRef();
        A.Part=Piece(R,P,D,C,Fuel?2:1,true,FRotator::ZeroRotator,Fuel);
        A.Fuel=Fuel; A.State.life=Fuel?36:20;
    };
    Block(V(0,0,-25),V(4200,3200,50),0x272339);
    Block(V(0,0,1170),V(4200,3200,40),Ink);
    for(int X=-20;X<=20;X++) Trim(V(X*100,0,1),V(1.6,3150,1),Steel);
    for(int Y=-15;Y<=15;Y++) Trim(V(0,Y*100,1),V(4100,1.6,1),Steel);
    for(int S:{-1,1}){
        int C=S<0?Rose:Aqua;
        if(S<0) Block(V(-2070,0,560),V(60,3200,1180),Ink);
        Block(V(0,S*1570,560),V(4200,60,1180),Steel);
        // Long ramps run up to both side balconies. Keep a clear lane beside them.
        Block(V(-1100,S*1170,181),V(1080,490,36),Steel,FRotator(21.8f,0,0));
        Block(V(620,S*1180,382),V(2360,720,36),0x32304A);
        Trim(V(620,S*819,384),V(2360,8,13),C,2);
        for(int J=0;J<10;J++){
            double X=-1630+J*107;
            Trim(V(X,S*1180,(X+1640)*.39+6),V(6,403,3),Amber,2);
        }
        for(int J=-4;J<=4;J++){
            int X=J*430;
            Trim(V(X,S*1520,540),V(44,40,1080),Ink);
            Trim(V(X,S*1494,560),V(9,8,1000),C,2);
            Trim(V(X,0,1100),V(30,3060,28),Steel);
            Trim(V(X,0,1082),V(9,3010,3),J%2?C:Lilac,2);
        }
        for(int X:{-460,620,1480}){
            Block(V(X,S*855,190),V(86,86,380),Steel);
            Trim(V(X,S*810,194),V(21,8,343),C,2);
            Light(V(X,S*700,270),C,9500,870);
            Light(V(X,S*1170,730),C,8200,820);
        }
        for(int X:{-1260,0,1280}) Light(V(X,S*310,350),0xFFD8BC,4900,980);
        for(int J=0;J<13;J++){
            int X=-480+J*150;
            if(J==6 || J==7) continue;
            Panel(V(X,S*827,463),V(146,7,125),0x277286);
            Trim(V(X,S*827,530),V(148,7,4),C,2);
        }
        // Breakable service doors and stocked bar.
        for(int J=0;J<5;J++) for(int K=0;K<4;K++)
            Panel(V(-830,S*(410+J*96),34+K*68),V(13,94,67),(J+K)%2?0x47576A:0x435067);
        Sign(V(-846,S*600,286),S>0?TEXT("VIP   //   02"):TEXT("BREACH   //   01"),C,48);
        for(int J=0;J<8;J++){
            int X=-320+J*110;
            Panel(V(X,S*612,56),V(107,80,110),0x583053);
            for(int K=0;K<3;K++) Panel(V(X+K*24-24,S*612,130),V(12,12,35),K%2?Amber:C);
        }
        for(int X:{-1000,780,1420}){
            Panel(V(X,S*445,66),V(77,77,132),Amber,true);
            Trim(V(X,S*445,1),V(110,110,2),Rose,2);
        }
        for(int J=0;J<4;J++){
            Block(V(1480,S*(315+J*116),135),V(130,113,270),Ink);
            for(int Z:{70,200}) Piece(R,V(1411,S*(315+J*116),Z),V(10,94,94),Steel,1,false,FRotator::ZeroRotator,true);
        }
    }
    // Freight exchange, connected to the dance floor and both VIP balconies.
    Block(V(4300,0,-25),V(4400,3200,50),0x212B40);
    // Pass underneath the sign through the floodgate into the tank yard.
    Block(V(6540,0,1070),V(80,3200,1100),Ink);
    for(int S:{-1,1}) Block(V(6540,S*1120,255),V(80,960,530),Ink);
    Block(V(6000,0,780),V(700,1740,40),0x393859);
    Trim(V(5647,0,782),V(7,1740,13),Amber,3);
    Sign(V(5638,0,711),TEXT("03    //    SKYLINE"),0xFFCE55,110);
    Sign(V(6490,0,575),TEXT("CARGO     77"),0x77EFFF,175);
    Sign(V(6490,0,1310),TEXT("N I G H T F A L L"),0xFF4280,140);
    for(int S:{-1,1}){
        int C=S<0?Amber:Aqua;
        Block(V(4300,S*1570,640),V(4400,60,1300),Ink);
        Block(V(2450,S*1180,380),V(1300,720,40),Steel);
        Block(V(3700,S*1150,581),V(1270,540,36),Steel,FRotator(18.435f,0,0));
        Block(V(5325,S*1180,780),V(2050,720,40),0x393859);
        Trim(V(2450,S*818,389),V(1300,7,10),C,2);
        Trim(V(3700,S*879,598),V(1270,9,10),C,2,FRotator(18.435f,0,0));
        Trim(V(5325,S*818,789),V(2050,7,10),C,2);
        for(int I=0;I<12;I++) Trim(V(3150+100*I,S*1150,421+I*33.333),V(7,510,4),C,2);
        for(int X:{2400,3050,4400,5350,6160}){
            int Z=X<4000?400:800;
            Block(V(X,S*847,Z*.5),V(80,72,Z),Steel);
            Trim(V(X-42,S*847,Z*.5),V(6,23,Z-36),C,2);
            Light(V(X,S*610,Z+265),C,15200,1140);
            Light(V(X,S*750,207),0xFFD8B4,7100,850);
        }
        for(int J=0;J<10;J++){
            double X=2280+J*435;
            Trim(V(X,S*1530,550),V(110,25,1100),Steel);
            Trim(V(X,S*1514,540),V(13,10,1060),C,2);
            double H=2500+(J*719)%2900;
            Trim(V(X,S*2130,H*.5),V(418,930,H),0x181A34);
            for(int K=0;K<10;K++) for(int L=-1;L<=1;L++){
                if((J+K*7+L)%4) Trim(V(X+L*111,S*1661,1390+K*103),V(78,12,23),(J+K)%3?C:Lilac,2);
            }
        }
        for(int J=0;J<4;J++){
            int X=2630+J*804+(S>0?220:0);
            int Y=S*(J%2?480:290);
            // Solid cargo bays provide persistent cover, side panels can be shot away.
            Block(V(X,Y,99),V(248,168,198),J%2?0x5C2941:0x244A5D);
            Trim(V(X,Y,201),V(248,168,5),C,2);
            for(int K=-2;K<=2;K++) Trim(V(X+K*44,Y-S*86,99),V(8,6,180),Steel);
            Panel(V(X+185,Y,64),V(72,72,128),Amber,true);
            Panel(V(X-190,Y,58),V(119,134,116),0x394765);
        }
        for(int X:{2450,4710,5350}){
            int Z=X<3000?400:800;
            Panel(V(X,S*944,Z+69),V(190,116,138),0x354158);
            Trim(V(X,S*1150,Z+1),V(15,230,2),C,2);
        }
        for(int X=2200;X<6500;X+=200)
            Trim(V(X,88*S,1),V(110,7,2),Amber,2);
        for(int J=3;J<8;J++)
            Trim(V(6488,S*(340+J*132),830),V(6,21,1450),J%2?C:Lilac,2);
    }
    Light(V(6020,0,1130),Lilac,18000,1220);
    Light(V(6000,0,570),Rose,16200,1100);
    Block(V(9520,0,-25),V(6040,6000,50),0x293345);
    Block(V(12540,0,820),V(80,6000,1700),Ink);
    Sign(V(12490,0,980),TEXT("IRON   /   BASIN"),0xFFC391,210);
    Sign(V(12370,0,505),TEXT("T-91    //    BASTION"),0xFF6452,105);
    Block(V(11850,0,380),V(640,4100,40),Steel);
    Trim(V(11527,0,385),V(6,4100,15),Rose,2);
    for(int S:{-1,1}){
        int C=S<0?0xFF6526:0x30F6D1;
        Block(V(6540,2260*S,645),V(80,1520,1350),Steel);
        Block(V(9500,2970*S,690),V(6000,60,1440),Ink);
        Block(V(8000,2350*S,181),V(1268,560,36),Steel,FRotator(18.435f,0,0));
        Block(V(10390,2460*S,380),V(3580,840,40),Steel);
        Trim(V(8000,2068*S,598-400),V(1268,9,10),C,2,FRotator(18.435f,0,0));
        Trim(V(10390,2036*S,388),V(3580,7,12),C,2);
        for(int J=0;J<12;J++){
            int X=6810+J*485;
            Trim(V(X,S*2925,733),V(82,36,1470),Steel);
            Trim(V(X,S*2899,733),V(12,9,1470),C,2);
            Trim(V(X,S*990,1),V(270,11,2),Amber,1);
            for(int K=0;K<6;K++)
                Trim(V(X+173,S*2921,660+K*100),V(210,14,30),K%3?C:Silver,2);
        }
        for(int X:{7070,8700,10200,11890}){
            Light(V(X,S*1670,670),C,31500,1670);
            Light(V(X,S*800,405),0xFFE2BE,15400,1240);
            Block(V(X,S*1400,118),V(260,230,236),0x49405D);
            Trim(V(X,S*1400,239),V(256,226,5),C,2);
            Panel(V(X+220,S*1410,69),V(89,89,138),Amber,true);
        }
        for(int J=0;J<3;J++){
            int X=7360+J*570;
            int Y=S*(J%2?370:810);
            Block(V(X,Y,84),V(201,198,168),0x3D4755);
            Trim(V(X,Y,171),V(200,192,6),C,2);
            Panel(V(X-183,Y,59),V(130,168,118),0x863433);
        }
        for(int X:{9200,10700,12100}){
            Block(V(X,2010*S,185),V(65,64,370),Ink);
            Panel(V(X,2140*S,478),V(178,127,156),Steel);
        }
    }
    for(int I=0;I<32;I++){
        FRotator A(0,11.25*I,0);
        Trim(V(10200,0,1)+A.Vector()*775,V(17,145,2),Amber,1,A);
    }
    // A striped yellow relay cuts every light in its own circuit.
    for(V P:{V(-940,-510,321),V(3840,1510,424),V(7720,-1500,278),V(11515,0,295)}){
        auto* Relay=Piece(R,P,V(41,142,118),Amber,3,true);
        Lamps.Add({nullptr,Relay,Night::Sector(P.X),true});
        for(int J:{-1,0,1}) Trim(P+V(-22,J*37,0),V(4,17,109),Ink,1,FRotator(0,0,16));
        Sign(P+V(-25,0,74),TEXT("POWER"),0xFFDD65,42);
    }
    BuildTank();
    Contact=GetActorLocation();
    Block(V(1730,0,382),V(460,1650,36),Ink);
    Trim(V(1497,0,387),V(5,1650,10),Rose,3);
    Sign(V(1490,0,550),TEXT("V O L T   /   0 9"),0xFFE9E9,133);
    Light(V(1240,0,680),Rose,18000,1020);
    for(int K=0;K<3;K++) for(int I=0;I<48;I++){
        float A=I*7.5f, Rad=FMath::DegreesToRadians(A),Radius=315+K*35;
        Trim(V(1870,Radius*FMath::Cos(Rad),704+Radius*FMath::Sin(Rad)),V(16,6,Radius*.125),K==1?Aqua:Rose,3,FRotator(0,0,-A));
    }
    for(int I=-5;I<=5;I++) for(int J=-4;J<=4;J++)
        Trim(V(I*108,J*108,2),V(104,104,2),(I+J)%2?0x291937:0x173447,1);
    for(int I=0;I<9;I++)
        Lasers.Add(Piece(R,V::ZeroVector,V(1700,2,2),I%2?Aqua:Rose,3));
    for(int I=0;I<10;I++){
        int Y=-900+I*200;
        Trim(V(-2020,Y,500),V(10,7,900),I%2?Amber:Lilac,2);
    }
}

void AFoundryRunner::BuildTank(){
    auto Pivot=[&](USceneComponent* Parent,V Pos){
        auto* Node=NewObject<USceneComponent>(Stage);
        Node->SetupAttachment(Parent);
        Node->SetRelativeLocation(Pos);
        Node->RegisterComponent();
        return Node;
    };
    Chassis=Pivot(Stage->GetRootComponent(),V(10200,0,0));
    TurretMount=Pivot(Chassis,V(0,0,184));
    TurretMount->SetRelativeRotation(FRotator(0,180,0));
    auto Plate=[&](USceneComponent* Base,V Pos,V Size,int C,int Region,bool Round=false,FRotator A=FRotator::ZeroRotator){
        auto* Part=Piece(Base,Pos,Size,C,1,true,A,Round);
        Part->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
        Part->SetCollisionResponseToAllChannels(ECR_Ignore);
        Part->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);
        Part->SetCollisionResponseToChannel(ECC_Pawn,ECR_Block);
        HullParts.Add(Part,Region);
    };
    Plate(Chassis,V(0,0,104),V(538,283,121),0x424B54,0);
    Plate(Chassis,V(-233,0,142),V(128,275,68),0x5D6065,0,false,FRotator(23,0,0));
    for(int S:{-1,1}){
        Plate(Chassis,V(0,S*165,61),V(543,74,114),Ink,1);
        for(int I=-3;I<=3;I++){
            Plate(Chassis,V(I*74,S*199,62),V(72,20,73),Steel,1,true);
            Plate(Chassis,V(I*74,S*210,62),V(36,9,36),0xA7722C,1,true);
            Plate(Chassis,V(I*77,S*167,127),V(71,78,27),0x62584B,1);
        }
        Plate(Chassis,V(230,S*87,169),V(80,76,80),Amber,3);
        Plate(TurretMount,V(-47,S*98,31),V(154,27,90),0x495A60,2);
        Plate(TurretMount,V(-125,S*76,45),V(52,37,73),Amber,3);
    }
    Plate(TurretMount,V(0,0,31),V(268,182,105),0x535A59,2);
    Plate(TurretMount,V(219,0,34),V(251,39,39),Steel,2);
    Plate(TurretMount,V(343,0,34),V(64,57,51),Ink,2);
    Plate(TurretMount,V(43,0,96),V(74,87,38),Amber,3);
    Plate(TurretMount,V(-74,0,106),V(61,74,55),Ink,2,true);
    for(int S:{-1,1}) Plate(TurretMount,V(135,S*62,46),V(13,42,18),Rose,2);
}
void AFoundryRunner::DamageTank(float Amount,int Region){
    if(ArmourState.hull<=0) return;
    Flash=.13f;
    if(!ArmourState.hit(Region,Amount)) return;
    V At=Chassis->GetComponentLocation()+V(0,0,135);
    for(auto& Pair:HullParts){
        auto* Part=CastChecked<UStaticMeshComponent>(Pair.Key);
        if(Pair.Value!=0){
            Sparks(Part->GetComponentLocation(),Amber,3);
            Debris(Part,Dice.VRand()*660);
        }else Part->SetMaterial(0,Mat(Ink,0));
    }
    HullParts.Reset();
    Tone(43,1.3f,1,.65f);
    Scorch(At,false); Score+=3000;
    Locked=false;
    if(Wave==Night::Waves && !Left && HP>0) Won=true;
}
void AFoundryRunner::StepTank(float Dt){
    if(ArmourState.hull<=0) return;
    V Base=Chassis->GetComponentLocation();
    const V PlayerAt=GetActorLocation();
    ArmourState.jam-=Dt;
    if(ArmourState.tracks>0 && !Locked){
        if(Base.Y>960) PatrolDir=-1;
        if(Base.Y<-960) PatrolDir=1;
        V Travel(0,PatrolDir*Dt*188,0);
        if(V::Dist2D(Base+Travel,PlayerAt)>495 || V::Dist2D(Base+Travel,PlayerAt)>V::Dist2D(Base,PlayerAt))
            Chassis->SetWorldLocation(Base+Travel);
        else PatrolDir=-PatrolDir;
    }
    V From=TurretMount->GetComponentLocation()+V(0,0,34);
    if(ArmourState.jam>0 || PlayerAt.X<6600 || !Night::detectable(Black[Night::Sector(PlayerAt.X)],LightOn,NoiseTime>0,V::Dist(From,PlayerAt))){
        Locked=false; CannonDelay=2; return;
    }
    FCollisionQueryParams Q(NAME_None,false,this);
    for(auto& Pair:HullParts) Q.AddIgnoredComponent(Pair.Key);
    FHitResult H;
    if(!Locked){
        LockedAim=PlayerAt+GetVelocity()*.20;
        if(GetWorld()->LineTraceSingleByChannel(H,From,PlayerAt,ECC_Visibility,Q)){
            CannonDelay=1.6f; return;
        }
    }
    V Heading=(LockedAim-From).GetSafeNormal();
    TurretMount->SetWorldRotation(FMath::RInterpConstantTo(TurretMount->GetComponentRotation(),Heading.Rotation(),Dt,79.f));
    if(V::DotProduct(Heading,TurretMount->GetForwardVector())<.988) return;
    CannonDelay-=Dt;
    if(!Locked && CannonDelay<.92f){ Locked=true; Tone(905,.27f,.58f); }
    if(CannonDelay<=0){
        auto* Shell=Piece(Stage->GetRootComponent(),From,V(51,19,19),Amber,3,false,Heading.Rotation(),true);
        Shots.Add({From,Heading*2870,3.f,0.f,46.f,ShellRound,Shell});
        Tone(52,.78f,.98f,.54f);
        CannonDelay=3.45f;
        Locked=false;
    }
}
void AFoundryRunner::SwitchOff(int Index){
    if(!Lamps.IsValidIndex(Index) || !Lamps[Index].Lens) return;
    auto& Unit=Lamps[Index];
    const int Zone=Unit.Zone;
    const bool All=Unit.Fuse;
    V At=Unit.Lens->GetComponentLocation();
    for(auto& L:Lamps) if(L.Lens && L.Zone==Zone && (All || &L==&Unit)){
        if(L.Bulb) L.Bulb->SetVisibility(false);
        TArray<USceneComponent*> Fittings;
        L.Lens->GetChildrenComponents(false,Fittings);
        for(auto* Fitting:Fittings) Fitting->DestroyComponent();
        L.Lens->DestroyComponent(); L.Lens=nullptr;
    }
    Sparks(At,Amber,15); Tone(156,.26f,.5f,.8f);
    Black[Zone]=!Lamps.ContainsByPredicate([Zone](const LampUnit& L){ return L.Zone==Zone && L.Bulb && L.Lens; });
    if(Black[Zone]){
        for(auto& L:Lamps) if(L.Zone==Zone && L.Lens){ L.Lens->DestroyComponent(); L.Lens=nullptr; }
        Score+=250; Bonus=8; Dash=0;
        UpdateLight();
    }
}
void AFoundryRunner::UpdateLight(){
    for(auto* Sign:Signs) Sign->SetVisibility(!Black[Night::Sector(Sign->GetComponentLocation().X)]);
    for(int I=Neons.Num()-1;I>=0;--I){
        auto& Glow=Neons[I];
        auto* Obj=Glow.MeshRef.Get();
        if(!Obj){ Neons.RemoveAtSwap(I); continue; }
        double X=Obj->GetComponentLocation().X;
        if(auto* Batch=Cast<UInstancedStaticMeshComponent>(Obj)){
            FTransform First;
            if(Batch->GetInstanceTransform(0,First,true)) X=First.GetLocation().X;
        }
        bool Off=Black[Night::Sector(X)];
        if(Off!=Glow.Dark){
            Obj->SetMaterial(0,Off?Mat(Ink,0):Mat(Glow.Color,Glow.Style));
            Glow.Dark=Off;
        }
    }
}
void AFoundryRunner::Equip(){
    for(auto* Part:ViewParts) Part->DestroyComponent();
    ViewParts.Reset();
    int I=Load.slot, C=Night::Arsenal[I].color;
    bool Double=I==Night::Breach || I==Night::Hellfire;
    auto Add=[&](V P,V D,int Color,int Style=0){
        ViewParts.Add(Piece(Grip,P,D,Color,Style));
    };
    Muzzle->SetRelativeLocation(V(I==Night::Sidearm?40:78,0,0));
    if(I==Night::Sidearm){
        Add(V(21,0,0),V(36,7,7),Steel,1);
        Add(V(14,0,-10),V(10,7,17),0x6B3423);
        Add(V(26,0,-5),V(17,5,4),Ink);
        Add(V(36,0,4),V(2,1.3,1.7),Amber);
        Add(V(12,1,-17),V(13,11,11),Ink);
        for(int J=0;J<6;J++) Add(V(7+J*1.4,0,0),V(.7,7.3,5),Ink);
        for(int J:{-1,1}) Add(V(9,J*2.7,4),V(1.7,1.4,1.6),Ink);
        Muzzle->SetLightColor(Tint(Amber));
        return;
    }
    Add(V(26,0,0),V(42,12,12),Steel);
    Add(V(7,0,-1),V(11,14,10),Ink);
    Add(V(28,-9,-7),V(24,8,9),0x43344D);
    Add(V(14,6,-9),V(14,7,10),0x3D3446);
    for(int S:{-1,1}){
        Add(V(25,S*6.2,1),V(29,.7,1),C,2);
        Add(V(13,S*4,7.5),V(2,1,3),C,2);
        if(Double){
            Add(V(60,S*4,1),V(48,7,7),Silver);
            Add(V(81,S*4,1),V(4,8,8),Ink);
        }
        if(I==1) Add(V(44,S*7,-1),V(30,4,10),Amber,1);
    }
    for(int K=0;K<7;K++) Add(V(19+K*3,0,6),V(1.7,10,1.3),Ink);
    if(I==Night::Kinetic){
        ViewParts.Add(Piece(Grip,V(29,-12,4),V(25,11,14),Aqua,2,false,FRotator::ZeroRotator,true));
        Add(V(27,-8,2),V(13,9,7),Ink);
    }
    if(!Double){
        Add(V(59,0,0),V(34,8,8),Ink);
        for(int K=0;K<5;K++) Add(V(49+K*5,0,0),V(2,10,10),I==1?Amber:Steel,I==1?2:1);
        Add(V(75,0,0),V(3,10,10),C,2);
    }
    Add(V(46,0,7),V(1,1,3),C,3);
    // Different receivers, muzzle assemblies and illuminated side rails.
    const auto& Spec=Night::Arsenal[I];
    double Width=5+I%4;
    Add(V(26,0,-10),V(11,Width,12+I%5),Ink);
    for(int Side:{-1,1}){
        Add(V(34,Side*7,-1),V(16,2,7),Steel);
        for(int J=0;J<3+I%4;J++) Add(V(29+J*2,Side*8.15,0),V(.7,.5,4),C,2);
        if(Spec.speed==0){
            Add(V(59,Side*8,0),V(41,4,8),Silver,1);
            Add(V(59,Side*6,2),V(39,1,2),C,3);
        }
        if(I==Night::Frost || I==Night::Inferno || I==Night::Reaper){
            ViewParts.Add(Piece(Grip,V(27,Side*10,-3),V(27,8,10),C,2,false,FRotator::ZeroRotator,true));
            for(int N:{19,35}) Add(V(N,Side*10,-3),V(2,9,11),Ink);
        }
    }
    if(Night::Radius(I)>0){
        Add(V(53,0,-3),V(41,17,17),Steel);
        for(int J:{41,54,67,74}) Add(V(J,0,-3),V(3,19,19),J==67?C:Ink,J==67?2:0);
        Add(V(32,-12,-4),V(17,9,13),Ink);
        Add(V(32,-12,3),V(13,7,1),C,2);
    }
    if(I==Night::Cyclone || I==Night::Trident || I==Night::Razor){
        int N=I==Night::Cyclone?6:3;
        for(int K=0;K<N;K++){
            auto Axis=FRotator(0,0,360.*K/N).RotateVector(V(0,7,0));
            Add(V(62,0,-2)+Axis,V(39,4,4),Silver);
            Add(V(79,0,-2)+Axis,V(2,5,5),C,2);
        }
    }
    Muzzle->SetLightColor(Tint(C));
}
void AFoundryRunner::Tone(float Hz,float Seconds,float Gain,float Noise){
    auto* W=NewObject<USoundWaveProcedural>(this);
    W->SetSampleRate(24000);
    W->NumChannels=1;
    W->Duration=Seconds;
    TArray<int16> Samples;
    int Count=int(24000*Seconds);
    Samples.Reserve(Count);
    for(int I=0;I<Count;I++){
        float U=float(I)/Count;
        float B=FMath::Sin(2*PI*Hz*(I/24000.f)*(1.6f-.6f*U));
        Samples.Add(int16(29000*(1-U)*(1-U)*FMath::Lerp(B,Dice.FRandRange(-1.f,1.f),Noise)));
    }
    W->QueueAudio(reinterpret_cast<const uint8*>(Samples.GetData()),Count*2);
    if(auto* Audio=UGameplayStatics::SpawnSound2D(this,W,Gain)) Audio->FadeOut(Seconds,0);
}
void AFoundryRunner::Debris(UStaticMeshComponent* Part,V Force){
    Part->DetachFromComponent(FDetachmentTransformRules::KeepWorldTransform);
    Part->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
    Part->SetCollisionObjectType(ECC_PhysicsBody);
    Part->SetCollisionResponseToAllChannels(ECR_Ignore);
    Part->SetCollisionResponseToChannel(ECC_WorldDynamic,ECR_Block);
    Part->SetCollisionResponseToChannel(ECC_WorldStatic,ECR_Block);
    Part->SetSimulatePhysics(true);
    Part->AddImpulse(Force+V(0,0,190),NAME_None,true);
    Part->AddAngularImpulseInDegrees(Dice.VRand()*600,NAME_None,true);
    Spares.Add(Part);
    if(Spares.Num()>72){
        TArray<USceneComponent*> AttachedParts;
        Spares[0]->GetChildrenComponents(false,AttachedParts);
        for(auto* Child:AttachedParts) Child->DestroyComponent();
        Spares[0]->DestroyComponent(); Spares.RemoveAt(0);
    }
}
void AFoundryRunner::Sparks(V Pos,int32 Color,int Count){
    for(int I=0;I<Count && Shots.Num()<290;I++){
        V Vel=Dice.VRand()*Dice.FRandRange(140.f,920.f)+V(0,0,210);
        auto* Dot=Piece(Stage->GetRootComponent(),Pos,V(9,2,2),Color,Color==Wine?1:3,false,Vel.Rotation());
        const float Lifetime = static_cast<float>(Dice.FRandRange(.12f,.46f));
        Shots.Add({Pos,Vel,Lifetime,1350.f,0.f,Fleck,Dot});
    }
}
void AFoundryRunner::Scorch(V P,bool Red){
    FHitResult H;
    if(!GetWorld()->LineTraceSingleByChannel(H,P+V(0,0,6),P-V(0,0,480),ECC_Visibility,FCollisionQueryParams(NAME_None,false,this))) return;
    auto* Mark=Piece(Stage->GetRootComponent(),H.ImpactPoint+V(0,0,2),V(Red?134:95,Red?103:65,2),Red?Wine:Ink,1,false,FRotator(0,Dice.FRand()*180,0),true);
    Marks.Add(Mark);
    while(Marks.Num()>180){Marks[0]->DestroyComponent();Marks.RemoveAt(0);}
}
void AFoundryRunner::Detail(FStreetTarget& Bot,int Color){
    // Armour remains attached when the parent goes into physics simulation.
    double K=Bot.Kind==2?1.32:1;
    auto Plate=[&](int Id,V Offset,V D,int C,int Style=0,bool Round=false, float Pitch=0){
        auto* Base=Bot.Pieces[Id];
        auto* Deco=Piece(Stage->GetRootComponent(),Bot.Pos+Offset*K,D*K,C,Style,false,FRotator(Pitch,0,0),Round);
        Deco->AttachToComponent(Base,FAttachmentTransformRules::KeepWorldTransform);
    };
    if(Bot.Human){
        // Adult street mercenaries: open faces, shaved sides, field jackets, harnesses.
        int Hair=Bot.Skin==0xD39168?0xBD653F:0x251A22;
        Plate(1,V(-4,0,11),V(34,34,23),Hair,0,true);
        Plate(1,V(-2,0,18),V(31,13,16),Bot.Kind?Hair:Color,0,true,-9);
        Plate(1,V(6,0,-10),V(22,25,18),Bot.Skin,0,true);
        Plate(1,V(16,0,-1),V(7,5,9),Bot.Skin,0,true,15);
        Plate(1,V(16,0,-9),V(3,12,2),0x6E3336,0,true);
        Plate(1,V(8,0,-15),V(17,21,10),Hair,0,true);
        Plate(0,V(0,0,33),V(23,23,24),Bot.Skin,0,true);
        Plate(0,V(-11,0,25),V(34,55,26),Ink,0,true);
        Plate(0,V(20,0,-2),V(3,3,54),Silver);
        for(int S:{-1,1}){
            int J=S<0?4:10;
            Plate(1,V(0,16*S,0),V(8,5,11),Bot.Skin,0,true);
            Plate(1,V(14,7*S,3),V(4,8,3),0xEADFD3,0,true);
            Plate(1,V(16,7*S,3),V(2,3,3),S<0?Ink:Aqua,S<0?0:2,true);
            Plate(1,V(14,7*S,6),V(4,10,2),Hair);
            Plate(0,V(16,S*16,9),V(6,7,40),Ink);
            Plate(0,V(19,S*15,14),V(4,8,4),Color,2);
            Plate(3,V(18,S*17,1),V(10,14,16),0x403537);
            Plate(J,V(4,S*10,3),V(16,6,24),0x434758);
            Plate(J+1,V(9,0,13),V(14,17,17),Ink,0,true);
            Plate(J+2,V(12,0,1),V(17,23,12),Steel,0,true);
            Plate(J+3,V(0,S*10,3),V(21,5,8),Color,2);
            Plate(J+4,V(14,0,0),V(11,21,20),Ink);
            Plate(J+4,V(22,0,0),V(17,15,16),Bot.Skin,0,true);
            if(!Bot.Kind) Plate(J+4,V(42,0,4),V(33,3,7),Silver,1,false,10);
        }
        Plate(17,V(22,0,0),V(31,7,7),Ink);
        Plate(17,V(3,0,8),V(18,6,4),Color,2);
        return;
    }
    Plate(1,V(-3,0,9),V(39,42,32),Ink,1,true);
    Plate(1,V(15,0,-8),V(15,23,17),Steel,0,true);
    Plate(0,V(0,0,32),V(36,43,14),Ink,0,true);
    Plate(0,V(-24,0,3),V(15,40,52),Ink);
    for(int I=-1;I<=1;I++){
        Plate(1,V(22,I*5,-9),V(3,2,9),Silver);
        Plate(0,V(19,0,-8+I*7),V(7,28,5),0x52617B,1);
    }
    for(int S:{-1,1}){
        int J=S<0?4:10;
        Plate(1,V(0,19*S,3),V(16,7,23),Steel,1,true);
        Plate(1,V(1,22*S,3),V(8,3,9),Color,2,true);
        Plate(2,V(5,11*S,0),V(3,6,3),0xFFFFFF,3);
        Plate(0,V(18,16*S,16),V(14,26,23),Bot.Kind==2?0xAB572A:0x48576F,1,false,-12);
        Plate(0,V(25,17*S,19),V(3,14,2),Color,2);
        Plate(3,V(18,17*S,0),V(15,13,16),Steel);
        Plate(J,V(8,0,-5),V(13,25,26),Steel,1,true);
        Plate(J+1,V(11,0,14),V(16,24,20),Ink,1,true);
        Plate(J+1,V(13,0,0),V(4,4,19),Color,2);
        Plate(J+2,V(12,0,1),V(19,24,14),Steel,1,true);
        Plate(J+3,V(0,0,8),V(32,32,28),Ink,0,true);
        Plate(J+4,V(18,0,0),V(15,22,22),Steel,1,true);
        Plate(J+5,V(0,0,6),V(37,34,Bot.Kind==2?30:14),Steel,1,true);
        if(!Bot.Kind) Plate(J+4,V(39,0,6),V(39,4,6),Color,2,false,12);
        if(Bot.Kind==2) Plate(0,V(-22,S*16,21),V(16,16,66),Amber,1,true);
    }
    Plate(17,V(23,0,0),V(25,8,7),Ink);
    Plate(17,V(6,0,9),V(20,4,3),Color,2);
}
void AFoundryRunner::Spray(V At,V Direction,int Amount){
    if(!Gore) return;
    for(int I=0;I<Amount && Shots.Num()<340;I++){
        V Flow=Direction.GetSafeNormal()*Dice.FRandRange(120.f,560.f)+Dice.VRand()*390+V(0,0,210);
        double Size=Dice.FRandRange(3.f,10.f);
        auto* Dot=Piece(Stage->GetRootComponent(),At,V(Size*2.35,Size,Size),I%3?Wine:0xED102A,1,false,Flow.Rotation(),true);
        Shots.Add({At,Flow,.93f,1490.f,0.f,Drop,Dot});
    }
}
void AFoundryRunner::Sever(FStreetTarget& Bot,int Limb,V Force){
    for(int I=0;I<Bot.Pieces.Num();I++){
        if(Night::Limb(I)!=Limb || !Bot.Pieces[I]) continue;
        auto* Part=Bot.Pieces[I];
        Bot.Pieces[I]=nullptr;
        if(Gore) Debris(Part,Force+Dice.VRand()*137);
        else {
            TArray<USceneComponent*> AttachedParts;
            Part->GetChildrenComponents(false,AttachedParts);
            for(auto* Child:AttachedParts) Child->DestroyComponent();
            Part->DestroyComponent();
        }
    }
    Bot.Wound=2.8f;
    Spray(Bot.Pos+V(0,0,Limb%2?119:71),Force,25);
}
void AFoundryRunner::SpawnWave(){
    ++Wave;
    Enemies.RemoveAll([](const FStreetTarget& Unit){ return Unit.State.life<=0; });
    RouteTime=0;
    Left=Night::WaveSize(Wave);
    for(int I=0;I<Left;I++){
        auto& B=Enemies.AddDefaulted_GetRef();
        B.Kind=(Wave>=3 && I==0)?2:((I+Wave)%2);
        B.Human=B.Kind!=2 && (I+Wave)%3!=0;
        const int Tones[]={0xBA7252,0xF5AE80,0x80472F,0xD39168};
        B.Skin=Tones[(I+Wave)%4];
        B.SideBias=I%2?1.f:-1.f;
        B.Decision=1.f+I*.44f;
        B.Task=B.Kind==2?0:(I+Wave)%3;
        B.LastSeen=Contact;
        B.State.life=B.Kind==2?465:B.Kind==1?95:70;
        B.Phase=I*1.41f;
        const V SpawnPoints[]={
            V(1080,-150,4),V(1030,165,4),V(520,-200,4),V(710,1120,404),V(890,-1120,404),
            V(2820,1110,404),V(3350,-215,4),V(4650,1190,804),V(5080,-1200,804),
            V(5990,0,804),V(4200,80,4),V(6150,-340,4),V(2140,-1190,404),
            V(-1330,-200,4),V(-1430,380,4),V(5550,1190,804),
            V(6900,970,4),V(8510,-950,4),V(9040,2440,404),V(10900,-2370,404),
            V(11900,80,404),V(11400,990,4),V(7250,-1860,4),V(9900,1830,4)};
        int Pick=(I+(Wave-1)*4)%24;
        for(int J=0;J<24;J++){
            V Candidate=SpawnPoints[(Pick+J)%24];
            if(V::Dist(Candidate,GetActorLocation())<750) continue;
            bool Used=false;
            for(const auto& Other:Enemies) if(&Other!=&B && V::Dist(Candidate,Other.Pos)<150) Used=true;
            if(!Used){ B.Pos=Candidate; break; }
        }
        B.Speed=B.Kind==0?425:B.Kind==1?277:250;
        B.Timer=.7f+I*.38f;
        int C=B.Kind==2?Amber:B.Kind==1?Lilac:Rose;
        auto Body=[&](V Size,int Col,int Style=0,bool Rounded=false){
            auto* P=Piece(Stage->GetRootComponent(),B.Pos,Size*(B.Kind==2?1.32:1.0),Col,Style,true,FRotator::ZeroRotator,Rounded);
            P->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
            P->SetCollisionResponseToAllChannels(ECR_Ignore);
            P->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);
            B.Pieces.Add(P);
        };
        if(B.Human){
            int Jacket=B.Kind?0x713544:0x265754;
            Body(V(41,57,66),Jacket,0,true);
            Body(V(32,32,40),B.Skin,0,true);
            Body(V(3,5,3),C,2);
            Body(V(38,44,21),Ink);
            for(int J=0;J<2;J++){
                Body(V(26,25,53),0x292438,0,true);
                Body(V(23,21,48),0x393446,0,true);
                Body(V(36,21,15),Ink,0,true);
                Body(V(25,26,45),Jacket,0,true);
                Body(V(40,18,19),B.Skin,0,true);
                Body(V(27,25,21),Jacket,0,true);
            }
            Body(V(7,11,7),Silver);
            Body(B.Kind?V(51,11,12):V(12,6,6),Steel);
            Detail(B,C);
            continue;
        }
        Body(V(38,57,65),B.Kind==2?0x834421:Steel);
        Body(V(35,36,43),Silver,1,true);
        Body(V(10,36,9),C,3);
        Body(V(42,51,20),Ink);
        for(int S:{-1,1}){
            Body(V(23,23,48),Ink);
            Body(V(22,20,45),Steel);
            Body(V(39,23,16),Ink);
            Body(V(28,27,42),Steel);
            Body(V(38,20,21),Ink);
            Body(V(32,27,14),C,2);
        }
        Body(V(8,36,10),C,2);
        Body(V(52,13,16),Silver);
        Detail(B,C);
    }
    Tone(95,.65f,.7f,.13f);
}
void AFoundryRunner::CountOut(FStreetTarget& Bot){
    if(Bot.Retired) return;
    Bot.Retired=true;
    Bot.Refuge=(GetActorLocation()-Bot.Pos).GetSafeNormal2D();
    --Left;
    if(!Left){ Delay=3.5f; Won=Wave==Night::Waves && ArmourState.hull<=0 && HP>0; }
}
void AFoundryRunner::Kill(FStreetTarget& Bot,V Force){
    bool AlreadyOut=Bot.Retired;
    CountOut(Bot);
    KillFlash=.36f;
    Spray(Bot.Pos+V(0,0,121),Force,74);
    if(Gore) for(int I=0;I<4;I++) Scorch(Bot.Pos+V(Dice.FRandRange(-83.f,83.f),Dice.FRandRange(-83.f,83.f),53),true);
    if(!AlreadyOut){
        Combo=ComboTime>0?Combo+1:1;
        Score+=100*Combo;
        ComboTime=3;
        if(HP>0) HP=FMath::Min(100.f,HP+8);
    }
    for(auto* P:Bot.Pieces) if(P){
        if(Gore) Debris(P,Force+Dice.VRand()*240);
        else {
            TArray<USceneComponent*> AttachedParts;
            P->GetChildrenComponents(false,AttachedParts);
            for(auto* Child:AttachedParts) Child->DestroyComponent();
            P->DestroyComponent();
        }
    }
    Bot.Pieces.Reset();
    Sparks(Bot.Pos+V(0,0,96),Gore?Wine:Rose,28);
    Scorch(Bot.Pos+V(0,0,45),Gore);
    Tone(76,.44f,.56f,.62f);

}
void AFoundryRunner::HurtPlayer(float Damage){
    if(HP<=0 || Dash>1.55f || Won) return;
    HP=FMath::Max(0.f,HP-Damage);
    Hurt=.35f;
    Tone(68,.27f,.6f,.37f);
}
void AFoundryRunner::UpdateRoutes(float Dt){
    RouteTime-=Dt;
    if(RouteTime>0) return;
    RouteTime=.32f;
    if(Survey){
        Survey=false;
        FCollisionQueryParams Probe(NAME_None,false,this);
        for(int I=0;I<Night::District::cells;I++){
            auto& Tile=MapGrid.tiles[I];
            if(Tile.z==Night::District::missing) continue;
            Tile.occupied=GetWorld()->OverlapBlockingTestByChannel(
                V(MapGrid.x(I),MapGrid.y(I),Tile.z+113),FQuat::Identity,ECC_Pawn,
                FCollisionShape::MakeBox(V(38,38,86)),Probe);
        }
    }
    // Each squad has a central route and two approach lanes to its last contact.
    V Feet=Contact-V(0,0,GetCapsuleComponent()->GetScaledCapsuleHalfHeight());
    for(int Wing=0;Wing<2;Wing++){
        int Goal=MapGrid.nearest(Feet.X+150,Feet.Y+(Wing?820:-820),Feet.Z);
        MapGrid.route(Goal);
        WingSteps[Wing].SetNumUninitialized(Night::District::cells);
        for(int I=0;I<Night::District::cells;I++) WingSteps[Wing][I]=MapGrid.tiles[I].next;
    }
    MapGrid.route(MapGrid.nearest(Feet.X,Feet.Y,Feet.Z));
}
void AFoundryRunner::StepEnemies(float Dt){
    if(Left>0) UpdateRoutes(Dt);
    const bool InShadow=Black[Night::Sector(GetActorLocation().X)];
    bool Covering=false;
    for(const auto& Unit:Enemies) if(!Unit.Retired && Unit.Burst>0 && Unit.Stun<=0) Covering=true;
    for(auto& B:Enemies){
        if(B.State.life<=0) continue;
        if(B.State.Step(Dt)){ Kill(B,V(0,0,220)); continue; }
        if(B.State.burn>0 && Dice.FRand()<Dt*13) Sparks(B.Pos+V(0,0,120),Amber,4);
        B.Wound-=Dt;
        if(B.Wound>0 && Dice.FRand()<Dt*22) Spray(B.Pos+V(0,0,101),V::UpVector,2);
        B.Freeze-=Dt;
        if(B.Freeze>0) continue;
        B.Timer-=Dt;
        B.Stun-=Dt;
        B.Suppression-=Dt;
        B.Peek-=Dt;
        V To=GetActorLocation()-B.Pos;
        double Dist=To.Size2D();
        V Dir=To.GetSafeNormal2D();
        V Side=V::CrossProduct(V::UpVector,Dir);
        int LostLegs=2-B.Injury.legs();
        float Sink=LostLegs*35.f;
        V Eye=B.Pos+V(0,0,142-Sink);
        FCollisionQueryParams Q(NAME_None,false,this);
        for(auto* Part:B.Pieces) if(Part) Q.AddIgnoredComponent(Part);
        FHitResult Cover;
        bool Blocked=GetWorld()->LineTraceSingleByChannel(Cover,Eye,Eyes->GetComponentLocation(),ECC_Visibility,Q);
        bool Rush=B.Kind==0 || !B.Pieces[17];
        bool Visible=!Blocked && Night::detectable(InShadow,LightOn,NoiseTime>0,Dist);
        if(Visible && !B.Retired){
            Contact=GetActorLocation();
            B.LastSeen=Contact;
        }else{
            B.LastSeen=Contact;
            To=B.LastSeen-B.Pos;
            Dist=To.Size2D(); Dir=To.GetSafeNormal2D(); Side=V::CrossProduct(V::UpVector,Dir);
            Blocked=true;
        }
        if(B.Retired){ Dir=B.Refuge; Side=V::CrossProduct(V::UpVector,Dir); }
        B.Decision-=Dt;
        B.Hide-=Dt;
        B.Advance-=Dt;
        bool OnLevel=FMath::Abs(To.Z-90)<125;
        bool Retreat=(B.Suppression>0 || B.State.life<45) && !Rush;
        auto* World=GetWorld();
        FCollisionQueryParams Probe(NAME_None,false,this);
        auto ClearLane=[&](V Goal){
            FHitResult Test;
            V Start=B.Pos+V(0,0,99);
            return !World->SweepSingleByChannel(Test,Start,Goal+V(0,0,99),FQuat::Identity,
                ECC_Pawn,FCollisionShape::MakeSphere(35),Probe);
        };
        // Seek a nearby position with a clear approach and broken enemy sightline.
        if(B.Decision<=0 && !B.Retired && !Rush && !Blocked && OnLevel && Dist<1850 && (Retreat || B.Task==0 || Covering)){
            B.Decision=Retreat?3.f:4.7f;
            B.SideBias*=-1;
            for(int Sign:{1,-1}){
                if(B.Hide>0) break;
                for(int Range:{240,420,610}){
                    V Place=B.Pos+Side*(Sign*B.SideBias*Range)+Dir*(Retreat?-145:120);
                    int Cell=MapGrid.nearest(Place.X,Place.Y,Place.Z,true);
                    if(Cell<0 || FMath::Abs(MapGrid.tiles[Cell].z-B.Pos.Z)>65) continue;
                    Place=V(MapGrid.x(Cell),MapGrid.y(Cell),MapGrid.tiles[Cell].z+3);
                    if(V::Dist2D(Place,B.Pos)<110 || !ClearLane(Place)) continue;
                    FHitResult Barrier;
                    if(World->LineTraceSingleByChannel(Barrier,Place+V(0,0,134),Eyes->GetComponentLocation(),ECC_Pawn,Probe)){
                        bool Claimed=false;
                        for(const auto& Ally:Enemies)
                            if(&Ally!=&B && !Ally.Retired && Ally.Hide>0 && V::Dist(Ally.Refuge,Place)<165) Claimed=true;
                        if(Claimed) continue;
                        B.Refuge=Place; B.Hide=float(V::Dist2D(Place,B.Pos)/B.Speed)+(Retreat?1.3f:.55f); break;
                    }
                }
            }
        }
        bool Flank=B.Task!=0 && Dist>930 && B.Advance<=0 && (Covering || Blocked || Dist>1550);
        bool Pathing=Flank || Blocked || !OnLevel || B.Advance>0 || (B.Pos.Z>300 && Dist>900);
        V Move=Dir;
        if(B.Hide>0 && !Rush && !B.Retired){
            Move=V::Dist2D(B.Refuge,B.Pos)>39?(B.Refuge-B.Pos).GetSafeNormal2D():V::ZeroVector;
        }else if(Pathing){
            int Cell=MapGrid.nearest(B.Pos.X,B.Pos.Y,B.Pos.Z,true);
            if(Cell>=0){
                int N=MapGrid.tiles[Cell].next;
                if(Flank && WingSteps[B.Task-1].IsValidIndex(Cell)){
                    int Alternate=WingSteps[B.Task-1][Cell];
                    if(Alternate>=0 && MapGrid.tiles[Alternate].distance<=MapGrid.tiles[Cell].distance+1)
                        N=Alternate;
                    else B.Advance=3;
                }
                if(N>=0){
                    V StepTo(MapGrid.x(N),MapGrid.y(N),MapGrid.tiles[N].z);
                    Move=(StepTo-B.Pos).GetSafeNormal2D();
                }
            }
        }else if(Rush){
            if(Dist<100) Move=V::ZeroVector;
            else if(Dist>390) Move=(Dir+Side*B.SideBias*.33).GetSafeNormal2D();
        }else{
            double Range=Retreat?1120:B.Kind==2?540:830;
            Move=(Side*B.SideBias*.70+Dir*FMath::Clamp((Dist-Range)/320.,-1.,1.)).GetSafeNormal2D();
        }
        if(!Pathing && B.Hide<=0){
            for(const auto& Mate:Enemies){
                if(&Mate==&B || Mate.Retired || V::Dist(B.Pos,Mate.Pos)>128) continue;
                Move+=(B.Pos-Mate.Pos).GetSafeNormal2D()*.8;
            }
        }
        if(Blocked && Dist<132 && OnLevel) Move=V::ZeroVector;
        if(B.Hide>0 && V::Dist2D(B.Refuge,B.Pos)<42 && !B.Retired) B.Peek=.65f;
        if(B.Stun>0 || LostLegs==2 || B.Retired) Move=V::ZeroVector;
        if(LostLegs==2 || B.Retired) B.Knock=V::ZeroVector;
        bool Moving=!Move.IsNearlyZero();
        V Offset=(Move.GetClampedToMaxSize(1)*(B.Speed*(1-.41*LostLegs))+B.Knock)*Dt;
        FHitResult H;
        if(ClearLane(B.Pos+Offset)) B.Pos+=Offset;
        else{
            B.Advance=.9f;
            if(ClearLane(B.Pos+V(Offset.X,0,0))) B.Pos.X+=Offset.X;
            if(ClearLane(B.Pos+V(0,Offset.Y,0))) B.Pos.Y+=Offset.Y;
        }
        B.Knock*=FMath::Max(0.f,1-7*Dt);
        if(World->LineTraceSingleByChannel(H,B.Pos+V(0,0,43),B.Pos-V(0,0,1200),ECC_Pawn,Probe))
            B.Pos.Z=FMath::Max(B.Pos.Z-800*Dt,H.ImpactPoint.Z+3);
        float Scale=B.Kind==2?1.32f:1.f;
        if(B.Peek>0 && !LostLegs) Sink+=23;
        float Bob=FMath::Sin(Clock*(Moving?12.f:3.f)+B.Phase)*(Moving?3.f:1.f);
        float Swing=Rush?FMath::Sin(Clock*10+B.Phase)*25:0;
        float Stride=Moving?FMath::Sin(Clock*10+B.Phase)*23:0;
        auto Pose=[&](int Id,double X,double Y,double Z,float Pitch=0){
            if(auto* P=B.Pieces[Id]){
                FRotator Rot=Dir.Rotation(); Rot.Pitch=Pitch;
                if(Night::Limb(Id)!=0 && Night::Limb(Id)!=2) Z+=Bob-Sink;
                else Z*=1-Sink/80;
                if(Id<3 && B.Stun>0) Rot.Pitch+=12;
                P->SetWorldLocationAndRotation(B.Pos+(Dir*X+Side*Y+V(0,0,Z))*Scale,Rot);
            }
        };
        Pose(0,0,0,113);Pose(1,3,0,165);Pose(2,B.Human?15:20,B.Human?11:0,166);Pose(3,0,0,84);
        for(int S:{-1,1}){
            int J=S<0?4:10;
            Pose(J,S*Stride*.34,S*16,63,-S*Stride);
            Pose(J+1,S*Stride*.8,S*16,28,-S*Stride*.4);
            Pose(J+2,S*Stride+7,S*16,10);
            Pose(J+3,4+S*Swing*.3,S*39,121,15+S*Swing);
            Pose(J+4,23+S*Swing*.6,S*34,107,S*Swing);
            Pose(J+5,0,S*39,142);
        }
        Pose(16,21,B.Human?-11:0,124); Pose(17,45,29,111);
        if(!B.Retired && !Blocked && B.Timer<=0 && B.Stun<=0 && B.Peek<=0){
            if(Rush){
                if(Dist<137 && FMath::Abs(To.Z)<180){ HurtPlayer(12); B.Timer=.95f; }
            }else{
                V M=B.Pos+V(0,0,115-Sink)+Dir*74;
                bool FriendInLine=false;
                for(const auto& Mate:Enemies){
                    if(&Mate==&B || Mate.Retired) continue;
                    V Center=Mate.Pos+V(0,0,110);
                    if(V::Dist(Center,FMath::ClosestPointOnSegment(Center,M,Eyes->GetComponentLocation()))<85)
                        FriendInLine=true;
                }
                if(FriendInLine){ B.SideBias*=-1; B.Timer=.32f; continue; }
                double Speed=B.Kind==2?1730:1430;
                V Lead=GetVelocity()*FMath::Clamp(Dist/Speed,0.,.48)*.58;
                V AimPoint=Eyes->GetComponentLocation()+Lead+Dice.VRand()*25;
                FHitResult MuzzleBlock;
                if(World->LineTraceSingleByChannel(MuzzleBlock,B.Pos+V(0,0,115-Sink),M,ECC_Pawn,Probe)){
                    B.Advance=.8f; B.Timer=.2f; continue;
                }
                V Vel=(AimPoint-M).GetSafeNormal()*Speed;
                auto* Orb=Piece(Stage->GetRootComponent(),M,V(23),Rose,3,false,FRotator::ZeroRotator,true);
                Shots.Add({M,Vel,3,0,B.Kind==2?10.f:7.f,Hostile,Orb});
                B.Burst++;
                if(B.Burst>=(B.Kind==2?4:2)){
                    B.Burst=0; B.Timer=B.Kind==2?1.12f:1.85f;
                    if(B.Task==0) B.Decision=0;
                }else B.Timer=.18f;
            }
        }
    }
}

void AFoundryRunner::Smash(FClubProp& Item,V Force){
    Survey=true;
    V P=Item.Part->GetComponentLocation();
    Item.State.life=0;
    Broken++;
    if(Item.Fuel){
        TArray<USceneComponent*> Fittings;
        Item.Part->GetChildrenComponents(false,Fittings);
        for(auto* Fitting:Fittings) Fitting->DestroyComponent();
        Item.Part->DestroyComponent();
    }
    else Debris(Item.Part,Force);
    Item.Part=nullptr;
    Sparks(P,Item.Fuel?Amber:Aqua,Item.Fuel?35:6);
    if(Item.Fuel) Tanks.Add(P);
}
void AFoundryRunner::PaintBurst(const FHitResult& Hit,V Flight,int Dye){
    auto* Surface=Hit.GetComponent();
    if(!Surface) return;
    V N=Hit.ImpactNormal.GetSafeNormal();
    V Tangent=V::VectorPlaneProject(Flight,N).GetSafeNormal();
    if(Tangent.IsNearlyZero()) Tangent=N.Rotation().RotateVector(V::RightVector);
    V Across=V::CrossProduct(N,Tangent);
    double Slant=1-FMath::Abs(V::DotProduct(Flight.GetSafeNormal(),N));
    bool BodyHit=Enemies.ContainsByPredicate([Surface](const FStreetTarget& Unit){
        return Unit.Pieces.ContainsByPredicate([Surface](auto* M){return M==Surface;});
    });
    double R=BodyHit?7.5:15.;
    V Origin=Hit.ImpactPoint+N*(BodyHit?2.4:1.6);
    // Fixed surfaces share one batch per pigment. Moving surfaces own their local stamps.
    bool MovingSurface=BodyHit || HullParts.Contains(Surface)
        || Props.ContainsByPredicate([Surface](const FClubProp& Prop){return Prop.Part==Surface;})
        || Lamps.ContainsByPredicate([Surface](const LampUnit& Unit){return Unit.Lens==Surface;});
    USceneComponent* Anchor=MovingSurface?static_cast<USceneComponent*>(Surface):Stage->GetRootComponent();
    const uint64 BatchId=(uint64(Anchor->GetUniqueID())<<32)|uint32(Dye);
    auto& BatchRef=PigmentBatches.FindOrAdd(BatchId);
    auto* Stains=BatchRef.Get();
    if(!Stains || Stains->GetAttachParent()!=Anchor || Stains->GetInstanceCount()>=2048){
        // Seal the full batch in place. Registered components live with their owner.
        Stains=NewObject<UInstancedStaticMeshComponent>(Stage);
        Stains->SetupAttachment(Anchor);
        Stains->SetAbsolute(false,false,true);
        Stains->SetStaticMesh(Ball);
        Stains->SetMaterial(0,Mat(Dye,2));
        Stains->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Stains->SetGenerateOverlapEvents(false);
        Stains->SetCanEverAffectNavigation(false);
        Stains->SetCastShadow(false);
        Stains->RegisterComponent();
        BatchRef=Stains;
    }
    // A small rolling pool illuminates nearby surfaces in the colour of the hit.
    if(PigmentLights.Num()>=6){
        if(auto* OldGlow=PigmentLights[0].Get()) OldGlow->DestroyComponent();
        PigmentLights.RemoveAt(0);
    }
    auto* Spill=NewObject<UPointLightComponent>(Stage);
    Spill->SetupAttachment(Surface);
    Spill->ComponentTags.Add(FName(TEXT("Pigment")));
    Spill->SetRelativeLocation(Surface->GetComponentTransform().InverseTransformPosition(Origin+N*19));
    Spill->SetCastShadows(false);
    Spill->SetLightColor(Tint(Dye));
    Spill->SetIntensity(460);
    Spill->SetAttenuationRadius(154);
    Spill->RegisterComponent();
    PigmentLights.Add(TWeakObjectPtr<UPointLightComponent>(Spill));
    TArray<FTransform> Splashes;
    Splashes.Reserve(15);
    auto Dab=[&](V At,double Length,double Width,V Along){
        Splashes.Emplace(FRotationMatrix::MakeFromXY(N,Along).Rotator(),At,V(BodyHit?4:1.6,Length,Width)/100.);
    };
    Dab(Origin,R*(2.2+Slant),R*1.82,Tangent);
    for(int I=0;I<9;I++){
        double A=(I+Dice.FRand()*.55)*.69813;
        V Out=Tangent*FMath::Cos(A)+Across*FMath::Sin(A);
        double L=R*Dice.FRandRange(.45f,1.31f);
        Dab(Origin+Out*R*.94+Tangent*R*Slant*.48,L,R*.38,Out);
        if(!BodyHit && I%2==0){
            V Point=Origin+Out*R*Dice.FRandRange(1.66f,2.95f);
            FHitResult Nearby;
            if(GetWorld()->LineTraceSingleByChannel(Nearby,Point+N*4,Point-N*6,ECC_Visibility,
                FCollisionQueryParams(NAME_None,false,this)) && Nearby.GetComponent()==Surface)
                Dab(Nearby.ImpactPoint+N*1.3,L*.34,L*.25,Out);
        }
        if(Shots.Num()<300){
            V Flow=(N*.8+Out)*Dice.FRandRange(110.f,440.f);
            auto* Dot=Piece(Stage->GetRootComponent(),Origin,V(9,4,4),Dye,4,false,Flow.Rotation(),true);
            Shots.Add({Origin,Flow,.27f,1150.f,0.f,Fleck,Dot});
        }
    }
    for(const FTransform& Stamp:Splashes) Stains->AddInstance(Stamp,true);
    Tone(325,.16f,.48f,.78f);
}
void AFoundryRunner::Impact(FClubShot& Shot,const FHitResult& H){
    V At=H.ImpactPoint;
    int W=Shot.Kind;
    if(W==Night::Kinetic) PaintBurst(H,Shot.Vel,Shot.Dye);
    V Force=Shot.Vel.GetSafeNormal()*(270+Night::Arsenal[W].kick*590);
    bool Flame=W==Night::Inferno || W==Night::Hellfire;
    auto* Part=H.GetComponent();
    for(int I=0;I<Lamps.Num();I++) if(Lamps[I].Lens && Lamps[I].Lens==Part){ SwitchOff(I); return; }
    if(const int* Region=HullParts.Find(Part)){
        DamageTank(Shot.Damage,*Region);
        Sparks(At,Amber,9);
        return;
    }
    for(auto& B:Enemies){
        if(B.State.life<=0) continue;
        int Id=B.Pieces.IndexOfByPredicate([&](auto* M){ return M==Part; });
        if(Id==INDEX_NONE) continue;
        bool Head=Id==1 || Id==2;
        B.Knock=Force*.48;
        B.Stun=W==Night::Breach?.27f:.065f;
        if(W==Night::Frost) B.Freeze=B.Kind==2?.43f:1.55f;
        if(W==Night::Reaper && HP>0) HP=FMath::Min(100.f,HP+6);
        if(Flash<=0) Tone(Head?1430:830,.087f,.32f,.22f);
        Flash=.13f;
        Sparks(At,Gore?Wine:Amber,4);
        Spray(At,Force,Head?31:13);
        int L=Night::Limb(Id);
        B.Suppression=1.5f;
        B.Decision=0;
        if(L>=0){
            if(B.Injury.strike(L,Shot.Damage*(W==Night::Breach?2.f:1.f))){
                Sever(B,L,Force);
                if(B.Injury.neutral() || (!B.Injury.legs() && B.Kind==0)){
                    if(!B.Retired) Score+=125;
                    CountOut(B);
                }
            }
            if(Flame) B.State.Hit(0,true);
        }else if(B.State.Hit(Shot.Damage*(Head?(W==Night::Needle?5.f:2.45f):1.f),Flame)) Kill(B,Force);
        if(W==Night::Arc){
            int Jumps=0;
            for(auto& Other:Enemies) if(&Other!=&B && Other.State.life>0 && V::Dist(Other.Pos,B.Pos)<660){
                Beam(At,Other.Pos+V(0,0,110),Lilac,4);
                Other.Stun=.58f;
                if(Other.State.Hit(37,false)) Kill(Other,Force);
                if(++Jumps==3) break;
            }
        }
        return;
    }
    for(auto& Item:Props) if(Item.Part && Item.Part==Part){
        if(Item.State.Hit(Shot.Damage,Flame)) Smash(Item,Force);
        break;
    }
    Sparks(At,Flame?Amber:Aqua,Flame?3:7);
}
void AFoundryRunner::Beam(V From,V To,int Color,float Width){
    V Delta=To-From;
    if(Delta.Size()<1) return;
    auto* Part=Piece(Stage->GetRootComponent(),(From+To)*.5,V(Delta.Size(),Width,Width),Color,3,false,Delta.Rotation());
    Shots.Add({From,V::ZeroVector,.089f,0.f,0.f,RayFX,Part});
}
void AFoundryRunner::Detonate(V At,int Slot){
    using namespace Night;
    int C=Arsenal[Slot].color;
    bool Pull=Slot==Singularity, EMP=Slot==Blackout;
    Sparks(At,C,36);
    Tone(Pull?112:EMP?475:54,.56f,.92f,.42f);
    if(!EMP && !Pull) Scorch(At,false);
    for(int I=0;I<16;I++){
        V A=FRotator(0,I*22.5,0).Vector(), B=FRotator(0,(I+1)*22.5,0).Vector();
        Beam(At+A*Radius(Slot)*.61,At+B*Radius(Slot)*.61,C,5);
    }
    for(auto& B:Enemies) if(B.State.life>0){
        V Delta=B.Pos+V(0,0,90)-At;
        float D=Splash(Slot,Delta.Size());
        if(D<=0) continue;
        V Push=Delta.GetSafeNormal2D()*(Pull?-3000:1000);
        B.Knock=Push;
        B.Stun=EMP?(B.Kind==2?1.4f:3.5f):Pull?1.2f:.4f;
        Flash=.14f;
        if(B.State.Hit(D,false)) Kill(B,Push);
    }
    V TankDelta=Chassis->GetComponentLocation()+V(0,0,130)-At;
    float TankHit=Splash(Slot,FMath::Max(0.,TankDelta.Size()-194.));
    if(TankHit>0){
        if(EMP) ArmourState.jam=5.f;
        else if(!Pull) DamageTank(TankHit,0);
    }
    for(int I=0;I<Lamps.Num();I++) if(Lamps[I].Lens && V::Dist(At,Lamps[I].Lens->GetComponentLocation())<Radius(Slot)*.75) SwitchOff(I);
    if(EMP || Pull) return;
    for(auto& Prop:Props) if(Prop.Part){
        V Delta=Prop.Part->GetComponentLocation()-At;
        if(Prop.State.Hit(Splash(Slot,Delta.Size()),Slot==Judgement)) Smash(Prop,Delta.GetSafeNormal()*780);
    }
    float Self=Splash(Slot,V::Dist(GetActorLocation(),At));
    if(Self>0) HurtPlayer(Self*.14f);
}
void AFoundryRunner::StepShots(float Dt){
    for(int I=Shots.Num()-1;I>=0;--I){
        // Impacts may append particles. Never hold a reference across an impact.
        auto S=Shots[I];
        if(S.Kind==Night::Wasp){
            double Best=.66;
            V Heading=S.Vel.GetSafeNormal();
            for(auto& B:Enemies) if(!B.Retired){
                V Dir=(B.Pos+V(0,0,116)-S.Pos).GetSafeNormal();
                double Dot=V::DotProduct(Dir,S.Vel.GetSafeNormal());
                if(Dot>Best){ Best=Dot; Heading=Dir; }
            }
            S.Vel=FMath::VInterpTo(S.Vel,Heading*2080,Dt,9.f);
        }
        V Next=S.Pos+S.Vel*Dt;
        Next.Z=S.Pos.Z+Night::Fall(S.Vel.Z,S.Gravity,Dt);
        S.Vel.Z-=S.Gravity*Dt;
        S.Life-=Dt;
        bool Remove=S.Life<=0;
        FHitResult H;
        if(S.Kind==Armed){
            for(const auto& Bot:Enemies)
                if(Bot.State.life>0 && V::Dist(Bot.Pos+V(0,0,75),S.Pos)<246){ Remove=true; break; }
            if(Remove) Detonate(S.Pos,Night::Tripwire);
        }else if(Remove && S.Kind<Night::Count && Night::Radius(S.Kind)>0){
            Detonate(S.Pos,S.Kind);
        }else if(!Remove && S.Kind!=Fleck && S.Kind!=RayFX){
            FCollisionQueryParams Q(NAME_None,false,this);
            if(S.Kind==Hostile) for(auto& Bot:Enemies) for(auto* M:Bot.Pieces) if(M) Q.AddIgnoredComponent(M);
            if(S.Kind==ShellRound) for(auto& Pair:HullParts) Q.AddIgnoredComponent(Pair.Key);
            bool Hit=GetWorld()->LineTraceSingleByChannel(H,S.Pos,Next,ECC_Visibility,Q);
            if(S.Kind==ShellRound){
                V Near=FMath::ClosestPointOnSegment(GetActorLocation(),S.Pos,Hit?H.ImpactPoint:Next);
                bool Direct=V::Dist(Near,GetActorLocation())<80;
                if(Hit || Direct){
                    V At=Direct?Near:H.ImpactPoint;
                    float D=Night::Blast(V::Dist(GetActorLocation(),At))*.25f;
                    if(D>0) HurtPlayer(D);
                    Sparks(At,Amber,42); Scorch(At,false); Tone(61,.55f,.96f,.55f);
                    for(auto& Prop:Props) if(Prop.Part && V::Dist(At,Prop.Part->GetComponentLocation())<310)
                        Smash(Prop,S.Vel.GetSafeNormal()*780);
                    Remove=true;
                }
            }else if(S.Kind==Hostile){
                V Near=FMath::ClosestPointOnSegment(GetActorLocation(),S.Pos,Hit?H.ImpactPoint:Next);
                V HeadPos=Eyes->GetComponentLocation();
                bool HeadHit=V::Dist(HeadPos,FMath::ClosestPointOnSegment(HeadPos,S.Pos,Hit?H.ImpactPoint:Next))<23;
                if(HeadHit || (V::Dist2D(Near,GetActorLocation())<43 && FMath::Abs(Near.Z-GetActorLocation().Z)<95)){
                    HurtPlayer(S.Damage); Remove=true;
                }
                if(Hit){ Sparks(H.ImpactPoint,Rose,4); Remove=true; }
            }else if(Hit){
                V At=H.ImpactPoint+H.ImpactNormal*3;
                if(S.Kind==Drop){
                    if(Gore){
                        if(Marks.Num()>=180){ Marks[0]->DestroyComponent(); Marks.RemoveAt(0); }
                        auto* Spot=Piece(Stage->GetRootComponent(),H.ImpactPoint+H.ImpactNormal*.65,V(1.8,Dice.FRandRange(13.f,39.f),Dice.FRandRange(9.f,25.f)),Wine,1,false,H.ImpactNormal.Rotation(),true);
                        Marks.Add(Spot);
                    }
                    Remove=true;
                }else if(S.Kind==Night::Tripwire){
                    S.Kind=Armed; S.Life=24; S.Gravity=0; S.Vel=V::ZeroVector; Next=At;
                    S.Mesh->SetWorldScale3D(V(.18,.18,.09));
                }else if(S.Kind==Night::Frag && S.Bounces<3){
                    Next=At;
                    S.Vel=S.Vel.MirrorByVector(H.ImpactNormal)*.53;
                    S.Bounces++;
                    Tone(415,.1f,.32f,.35f);
                }else if(Night::Radius(S.Kind)>0){
                    Detonate(At,S.Kind);
                    Remove=true;
                }else{
                    Impact(S,H);
                    if(S.Kind==Night::Razor && S.Bounces<4){
                        Next=At; S.Vel=S.Vel.MirrorByVector(H.ImpactNormal); S.Bounces++;
                    }else Remove=true;
                }
            }
        }
        if(Remove){
            S.Mesh->DestroyComponent();
            Shots.RemoveAtSwap(I);
        }else{
            S.Pos=Next;
            if(S.Kind!=RayFX) S.Mesh->SetWorldLocation(Next);
            if(S.Kind==1) S.Mesh->SetWorldScale3D(V(.08+.45*(.52-S.Life)));
            Shots[I]=S;
        }
    }
    for(auto& P:Props){
        if(!P.Part || P.State.burn<=0) continue;
        if(Dice.FRand()<Dt*11) Sparks(P.Part->GetComponentLocation(),Amber,3);
        if(P.State.Step(Dt)) Smash(P,V::UpVector*150);
    }
    while(!Tanks.IsEmpty()){
        V At=Tanks.Pop();
        Tone(55,.88f,1,.48f);
        Scorch(At,false);
        for(auto& B:Enemies) if(B.State.life>0){
            float D=Night::Blast(V::Dist(At,B.Pos));
            if(D>0 && B.State.Hit(D,true)) Kill(B,(B.Pos-At).GetSafeNormal()*1100);
        }
        for(auto& Prop:Props) if(Prop.Part){
            V To=Prop.Part->GetComponentLocation()-At;
            if(Prop.State.Hit(Night::Blast(To.Size()),false)) Smash(Prop,To.GetSafeNormal()*780);
        }
        float D=Night::Blast(V::Dist(GetActorLocation(),At));
        if(D>0) HurtPlayer(D*.19f);
    }
}
void AFoundryRunner::Report(int Slot){
    const auto& Gun=Night::Arsenal[Slot];
    // Single voice per shot: transient, pitched body, metallic return and tail.
    float Duration=.115f+.34f*Gun.kick;
    auto* W=NewObject<USoundWaveProcedural>(this);
    W->SetSampleRate(24000);
    W->NumChannels=1;
    W->Duration=Duration;
    int Count=int(Duration*24000);
    TArray<int16> Samples;
    Samples.Reserve(Count);
    float Phase=0, Low=0;
    FRandomStream Noise(731+Note+Slot);
    for(int J=0;J<Count;J++){
        float T=J/24000.f, Envelope=1-T/Duration;
        float N=Noise.FRand()*2-1;
        Low+=.18f*(N-Low);
        Phase+=2*PI*Gun.pitch*(.63f+1.6f*FMath::Exp(-38*T))/24000;
        float Click=T<.012f?N*(1-T/.012f):0;
        float Tail=T>.062f && T<.081f?N*.23f:0;
        float Signal=Gun.speed==0?.58f*FMath::Sin(Phase)+.19f*FMath::Sin(Phase*2.013f):
            Low*1.35f+.59f*FMath::Sin(Phase)+.22f*N;
        if(Slot==Night::Inferno) Signal=Low*1.8f+N*.16f;
        float Value=(Signal*Envelope*Envelope+Click*.8f+Tail)*(.65f+Gun.kick*.6f);
        Samples.Add(int16(FMath::Clamp(Value,-1.f,1.f)*29000));
    }
    W->QueueAudio(reinterpret_cast<const uint8*>(Samples.GetData()),Count*2);
    if(auto* Audio=UGameplayStatics::SpawnSound2D(this,W,.87f)) Audio->FadeOut(Duration,0);
}
void AFoundryRunner::Fire(){
    int Count=Load.Fire();
    if(!Count) return;
    NoiseTime=.91f;
    Contact=GetActorLocation();
    int I=Load.slot;
    auto Def=Night::Arsenal[I];
    V Eye=Eyes->GetComponentLocation(), Fwd=Eyes->GetForwardVector();
    V Tip=Grip->GetComponentLocation()+Grip->GetForwardVector()*(I==Night::Sidearm?41:79);
    FHitResult H;
    FCollisionQueryParams Q(NAME_None,false,this);
    if(GetWorld()->LineTraceSingleByChannel(H,Eye,Tip,ECC_Visibility,Q)) Tip=Eye;
    V Goal=Eye+Fwd*6200;
    bool Direct=GetWorld()->LineTraceSingleByChannel(H,Eye,Goal,ECC_Visibility,Q);
    if(Direct) Goal=H.ImpactPoint;
    if(Def.speed==0){
        V End=Goal;
        for(int HitCount=0;Direct && HitCount<5;HitCount++){
            FClubShot Bolt{Eye,Fwd*9000,.1f,0.f,Def.damage,I,nullptr};
            if(I==Night::Longbow){
                for(auto& B:Enemies) if(B.Pieces.ContainsByPredicate([&](auto* M){ return M==H.GetComponent(); }))
                    for(auto* PiecePtr:B.Pieces) if(PiecePtr) Q.AddIgnoredComponent(PiecePtr);
                Q.AddIgnoredComponent(H.GetComponent());
            }
            Impact(Bolt,H);
            if(I!=Night::Longbow || HitCount==4) break;
            End=Eye+Fwd*6200;
            Direct=GetWorld()->LineTraceSingleByChannel(H,Eye,End,ECC_Visibility,Q);
            if(Direct) End=H.ImpactPoint;
        }
        Beam(Tip,End,Def.color,I==Night::Longbow?5:2);
    }else for(int J=0;J<Count;J++){
        V Dir=Dice.VRandCone((Goal-Tip).GetSafeNormal(),Def.spread*(Aim>.5f?.55f:1.f));
        if(I==Night::Trident) Dir=Dir.RotateAngleAxis((J-1)*(Aim>.5f?1.1:4.7),V::UpVector);
        if(I==Night::Hailstorm || I==Night::Frag) Dir=Dir.RotateAngleAxis(I==Night::Hailstorm?-24:-12,Eyes->GetRightVector());
        Dir.Normalize();
        double Size=Night::Radius(I)>0?17:I==Night::Inferno?14:7;
        V Shape=I==Night::Razor?V(26,26,4):V(Size);
        int Dye=I==Night::Kinetic?Night::Pigment(Load.rounds[I]):Def.color;
        auto* Orb=Piece(Stage->GetRootComponent(),Tip,Shape,Dye,I==Night::Kinetic?4:3,false,FRotator::ZeroRotator,true);
        float Life=I==Night::Inferno?.57f:I==Night::Frag?1.32f:2.6f;
        Shots.Add({Tip,Dir*Def.speed,Life,Def.gravity,Def.damage,I,Orb,0,Dye});
    }
    Kick=Def.kick;
    Recoil=FMath::Min(2.4f,Recoil+Kick*Kick*(Aim>.5f?.7f:1.55f));
    if(I!=Night::Inferno) Beam(Tip,Tip+Fwd*(9+Kick*41),Def.color,4+Kick*8);
    Report(I);
}
void AFoundryRunner::Preferences(bool Write){
    const TCHAR* Section=TEXT("Overkill.Controls");
    if(!Write){
        Controls=Defaults();
        GConfig->GetFloat(Section,TEXT("Sensitivity"),Sensitivity,GGameUserSettingsIni);
        GConfig->GetFloat(Section,TEXT("Zoom"),ZoomSensitivity,GGameUserSettingsIni);
        GConfig->GetBool(Section,TEXT("InvertY"),InvertY,GGameUserSettingsIni);
        GConfig->GetBool(Section,TEXT("Blood"),Gore,GGameUserSettingsIni);
        bool Migrated=false;
        GConfig->GetBool(Section,TEXT("SensitivityV2"),Migrated,GGameUserSettingsIni);
        Sensitivity=Night::InitialSensitivity(Sensitivity,Migrated);
        ZoomSensitivity=FMath::Clamp(ZoomSensitivity,.1f,1.5f);
        for(int I=0;I<BindCount;I++){
            FString Value;
            if(GConfig->GetString(Section,*FString::Printf(TEXT("Bind%d"),I),Value,GGameUserSettingsIni)){
                FKey Key{FName(*Value)};
                if(Key.IsValid()) Controls[I]=Key;
            }
        }
        return;
    }
    GConfig->SetBool(Section,TEXT("SensitivityV2"),true,GGameUserSettingsIni);
    GConfig->SetFloat(Section,TEXT("Sensitivity"),Sensitivity,GGameUserSettingsIni);
    GConfig->SetFloat(Section,TEXT("Zoom"),ZoomSensitivity,GGameUserSettingsIni);
    GConfig->SetBool(Section,TEXT("InvertY"),InvertY,GGameUserSettingsIni);
    GConfig->SetBool(Section,TEXT("Blood"),Gore,GGameUserSettingsIni);
    for(int I=0;I<BindCount;I++)
        GConfig->SetString(Section,*FString::Printf(TEXT("Bind%d"),I),*Controls[I].ToString(),GGameUserSettingsIni);
    GConfig->Flush(false,GGameUserSettingsIni);
}
bool AFoundryRunner::HandleMenu(APlayerController* PC){
    auto Press=[PC](FKey Key){ return PC->WasInputKeyJustPressed(Key); };
    bool WantPointer=PauseMenu || !Started || HP<=0 || Won;
    if(WantPointer!=CursorMode){
        CursorMode=WantPointer;
        PC->bShowMouseCursor=CursorMode;
        if(CursorMode){
            FInputModeGameAndUI Mode;
            Mode.SetHideCursorDuringCapture(false);
            Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
            PC->SetInputMode(Mode);
        }else{
            PC->SetInputMode(FInputModeGameOnly());
            return true;
        }
    }
    bool Click=Press(EKeys::LeftMouseButton);
    bool Moved=false;
    if(CursorMode){
        int32 W=0,H=0;
        float MX=0,MY=0;
        PC->GetViewportSize(W,H);
        if(PC->GetMousePosition(MX,MY) && W>0 && H>0){
            Moved=MX/W!=PointerX || MY/H!=PointerY;
            PointerX=MX/W; PointerY=MY/H;
        }else if(DragRow<0) PointerX=PointerY=-1;
    }
    if(!PC->IsInputKeyDown(EKeys::LeftMouseButton)){
        SuppressShot=false;
        if(DragRow>=0){ DragRow=-1; Preferences(true); }
    }
    if(Click && CursorMode) SuppressShot=true;
    if(HP<=0 || Won){
        if(Click && PointerX>.07f && PointerX<.5f && PointerY>.66f && PointerY<.78f){
            UGameplayStatics::OpenLevel(this,FName(TEXT("/Engine/Maps/Entry")));
            return true;
        }
        return false;
    }
    if(!Started && !PauseMenu && Click){
        if(PointerX>.07f && PointerX<.59f && PointerY>.44f && PointerY<.52f){
            Armory=PointerX<.307f; MenuRow=Armory && Load.slot<Night::Sidearm?Load.slot:0; PauseMenu=true;
        }else if(PointerX>.07f && PointerX<.5f && PointerY>.66f && PointerY<.78f){
            Started=true; Delay=1;
        }
        return true;
    }
    if(Binding){
        if(Press(EKeys::P)||Press(EKeys::Escape)){ Binding=false; return true; }
        TArray<FKey> Keys;
        EKeys::GetAllKeys(Keys);
        for(const auto& Key:Keys){
            if(Key.IsGamepadKey() || Key==EKeys::MouseX || Key==EKeys::MouseY || Key==EKeys::MouseWheelAxis || !Press(Key)) continue;
            if(Key==EKeys::G || Key==EKeys::Tab || Key==EKeys::K || Key==EKeys::F5 || Key==EKeys::F10 || Key==EKeys::Enter || Key==EKeys::BackSpace) continue;
            bool Fixed=false;
            for(auto D:Digits) if(Key==D) Fixed=true;
            if(Fixed) continue;
            int Id=MenuRow-4;
            int Old=Controls.IndexOfByKey(Key);
            if(Old!=INDEX_NONE) Controls[Old]=Controls[Id];
            Controls[Id]=Key;
            Binding=false;
            Preferences(true);
            break;
        }
        return true;
    }
    if(Press(EKeys::P) || Press(EKeys::Tab) || Press(EKeys::Escape)){
        bool WantArmory=Press(EKeys::Tab);
        if(PauseMenu && (Press(EKeys::Escape) || Armory==WantArmory)) PauseMenu=false;
        else { PauseMenu=true; Armory=WantArmory; MenuRow=Armory && Load.slot<Night::Sidearm?Load.slot:0; }
        return true;
    }
    if(!PauseMenu) return false;
    if(Armory && (Press(EKeys::G) || (Click && PointerX>.405f && PointerX<.68f && PointerY>.84f && PointerY<.94f))){
        if(Load.slot!=Night::Sidearm) PreviousSlot=Load.slot;
        Load.Select(Night::Sidearm); Equip(); PauseMenu=false; return true;
    }
    if(Click && PointerX>.66f && PointerX<.92f && PointerY>.055f && PointerY<.15f){
        Armory=!Armory; MenuRow=Armory && Load.slot<Night::Sidearm?Load.slot:0; return true;
    }
    if(Click && PointerY>.84f && PointerY<.94f && PointerX>.70f && PointerX<.90f){
        PauseMenu=false; return true;
    }
    bool ResetClick=Click && !Armory && PointerX>.45f && PointerX<.68f && PointerY>.84f && PointerY<.94f;
    int Hover=Night::MenuHit(PointerX,PointerY);
    if((Moved || Click) && Hover>=0 && DragRow<0) MenuRow=Hover;
    if(!Armory && Click && Hover>=0 && Hover<2 && PointerX>=.29f) DragRow=Hover;
    if(DragRow>=0){
        MenuRow=DragRow;
        (DragRow==0?Sensitivity:ZoomSensitivity)=Night::Slider(DragRow,PointerX);
        return true;
    }
    bool Pick=Press(EKeys::Enter) || (Click && Hover>=0);
    int Rows=Armory?int(Night::Sidearm):int(BindCount)+4;
    int Vertical=int(Press(EKeys::Down)||Press(EKeys::MouseScrollDown))-int(Press(EKeys::Up)||Press(EKeys::MouseScrollUp));
    int Horizontal=int(Press(EKeys::Right))-int(Press(EKeys::Left));
    MenuRow=(MenuRow+Rows+Vertical+(Armory?10*Horizontal:0))%Rows;
    if(Armory){
        if(Pick){ Load.Select(MenuRow); Equip(); PauseMenu=false; }
        return true;
    }
    if(ResetClick || Press(EKeys::BackSpace)){
        Controls=Defaults(); Sensitivity=1.8f; ZoomSensitivity=.57f; InvertY=false; Preferences(true);
    }else if(MenuRow<4 && (Horizontal || Pick)){
        if(MenuRow==0) Sensitivity=FMath::Clamp(Sensitivity+.05f*Horizontal,.1f,4.f);
        if(MenuRow==1) ZoomSensitivity=FMath::Clamp(ZoomSensitivity+.05f*Horizontal,.1f,1.5f);
        if(MenuRow==2) InvertY=!InvertY;
        if(MenuRow==3) Gore=!Gore;
        Preferences(true);
    }else if(MenuRow>=4 && Pick) Binding=true;
    return true;
}
void AFoundryRunner::Tick(float DeltaSeconds){
    Super::Tick(DeltaSeconds);
    auto* PC=Cast<APlayerController>(GetController());
    if(!PC || !Stage) return;
    float Dt=FMath::Min(DeltaSeconds,.05f);
    auto Press=[PC](FKey Key){ return PC->WasInputKeyJustPressed(Key); };
    auto Held=[PC](FKey Key){ return PC->IsInputKeyDown(Key); };
    if(Press(EKeys::F10)){ PC->ConsoleCommand(TEXT("quit")); return; }
    if(HandleMenu(PC)) return;
    if(Press(EKeys::F5) || ((HP<=0 || Won) && Press(EKeys::R))){
        UGameplayStatics::OpenLevel(this,FName(TEXT("/Engine/Maps/Entry"))); return;
    }
    if(Press(EKeys::K)){ Gore=!Gore; Preferences(true); }
    if(Press(Controls[LightKey])) { LightOn=!LightOn; Torch->SetVisibility(LightOn); Tone(730,.08f,.23f); }
    if(HP<=0 || Won || PauseMenu) return;
    Clock+=Dt;
    for(int I=0;I<Lasers.Num();I++){
        FRotator Rot(-19+9*FMath::Sin(Clock+I),180+(I-4)*9+14*FMath::Sin(Clock*1.5+I*.2),0);
        Lasers[I]->SetWorldLocationAndRotation(V(1440,0,890)+Rot.Vector()*850,Rot);
    }
    if(!Started && Press(EKeys::Enter)) { Started=true; Delay=1; }
    if(!Started) return;
    if(!Left && Wave<Night::Waves && (Delay-=Dt)<=0) SpawnWave();
    float X,Y;
    PC->GetInputMouseDelta(X,Y);
    float Sens=.135f*Sensitivity*FMath::Lerp(1.f,ZoomSensitivity,Aim);
    KillFlash=FMath::Max(0.f,KillFlash-Dt);
    float Lift=FMath::Min(Recoil,Dt*32.f);
    Recoil-=Lift;
    auto Rot=PC->GetControlRotation();
    Rot.Yaw+=X*Sens;
    Rot.Pitch=FMath::Clamp(FRotator::NormalizeAxis(Rot.Pitch+Night::PitchInput(Y,Sens,InvertY)+Lift),-82.f,82.f);
    Rot.Roll=0;
    PC->SetControlRotation(Rot);
    SetActorRotation(FRotator(0,Rot.Yaw,0));
    const float TargetLean=Night::LeanInput(Held(Controls[LeanLeftKey]),Held(Controls[LeanRightKey]));
    Lean=FMath::FInterpTo(Lean,TargetLean,Dt,13.f);
    const V Origin=GetActorLocation()+V(0,0,66);
    const V Shoulder=FRotator(0,Rot.Yaw,0).RotateVector(V(0,Lean*57,-5*FMath::Abs(Lean)));
    FHitResult Wall;
    if(GetWorld()->SweepSingleByChannel(Wall,Origin,Origin+Shoulder,FQuat::Identity,ECC_Visibility,
        FCollisionShape::MakeSphere(13),FCollisionQueryParams(NAME_None,false,this))) Lean*=Wall.Time;
    Eyes->SetRelativeLocation(V(0,Lean*57,66-5*FMath::Abs(Lean)));
    Rot.Roll=Lean*12;
    Eyes->SetWorldRotation(Rot);
    V Axis=GetActorForwardVector()*(int(Held(Controls[ForwardKey]))-int(Held(Controls[BackKey])))+GetActorRightVector()*(int(Held(Controls[RightKey]))-int(Held(Controls[LeftKey])));
    GetCharacterMovement()->MaxWalkSpeed=Held(Controls[RunKey])?890:610;
    AddMovementInput(Axis.GetSafeNormal(),1);
    if(Press(Controls[JumpKey])) Jump();
    if(!Held(Controls[JumpKey])) StopJumping();
    Dash-=Dt*(Bonus>0?2.8f:1.f);
    if(Press(Controls[DashKey]) && Dash<=0){ LaunchCharacter((Axis.IsNearlyZero()?GetActorForwardVector():Axis.GetSafeNormal())*1670,true,false);Dash=1.8f; }
    int Choice=Load.slot;
    if(Press(EKeys::G)){
        if(Choice==Night::Sidearm) Choice=PreviousSlot;
        else { PreviousSlot=Choice; Choice=Night::Sidearm; }
    }
    if(Press(Controls[BankKey])) Choice=Night::Cycle(Choice,10);
    if(Press(Controls[NextKey])) Choice=Night::Cycle(Choice,1);
    if(Press(Controls[PrevKey])) Choice=Night::Cycle(Choice,-1);
    for(int N=0;N<10;N++) if(Press(Digits[N])) Choice=(Choice==Night::Sidearm?0:(Choice/10)*10)+N;
    if(Choice!=Load.slot){ Load.Select(Choice); Equip(); Tone(320,.11f,.25f,.6f); }
    if(Press(Controls[ReloadKey])) Load.Fill();
    bool Reloading=Load.reload>0;
    Load.Step(Dt);
    if(Reloading && Load.reload<=0) Tone(560,.13f,.46f,.65f);
    Flash=FMath::Max(0.f,Flash-Dt);
    ComboTime-=Dt;
    Hurt=FMath::Max(0.f,Hurt-Dt);
    Kick=FMath::Max(0.f,Kick-5*Dt);
    Aim=FMath::FInterpTo(Aim,Held(Controls[AimKey])&&Load.reload<=0?1:0,Dt,17);
    Eyes->SetFieldOfView(94-(Load.slot==Night::Needle?56:26)*Aim+Kick*2);
    float Reload=Load.reload>0?FMath::Sin(PI*Load.reload/Night::Arsenal[Load.slot].reload):0;
    Grip->SetRelativeLocation(V(12-Kick*6,18*(1-Aim),-16+7*Aim-Reload*17+(1-Aim)*FMath::Sin(Clock*12)*Axis.Size()*.72));
    Grip->SetRelativeRotation(FRotator(9*Kick-Reload*30,0,Reload*29));
    if(!SuppressShot && (Load.slot==Night::Sidearm?Press(Controls[FireKey]):Held(Controls[FireKey]))) Fire();
    Muzzle->SetIntensity(Black[Night::Sector(GetActorLocation().X)]?0.f:22000*Kick*Kick);
    StepTank(Dt);
    StepShots(Dt);
    ScanTime-=Dt;
    if(ScanTime<=0){ ScanTime=.12f; UpdateLight(); }
    Bonus-=Dt; NoiseTime-=Dt;
    StepEnemies(Dt);
    if(GetActorLocation().Z < -500) HP=0;
    Beat-=Dt;
    if(Beat<=0){
        Beat=.115f;
        static const float Bass[]={55,55,82,55,65,98,73,55};
        if(Note%4==0) Tone(64,.26f,.26f,.06f);
        if(Note%2) Tone(Bass[(Note/2)%8],.17f,.12f,.09f);
        if(Note%4==2) Tone(2800,.065f,.08f,.96f);
        Note++;
    }
}
void AFoundryHud::DrawHUD(){
    Super::DrawHUD();
    auto* P=Cast<AFoundryRunner>(GetOwningPawn());
    if(!P || !Canvas) return;
    float W=Canvas->SizeX,H=Canvas->SizeY,S=W/1600.f;
    auto Text=[&](FString T,float X,float Y,int C,float Size){
        DrawText(T,Tint(C),X*W,Y*H,GEngine->GetLargeFont(),Size*S,false);
    };
    if(P->Hurt>0) DrawRect(FLinearColor(1,0,.03f,P->Hurt*.72f),0,0,W,H);
    if(P->PauseMenu){
        DrawRect(FLinearColor(.003f,.006f,.018f,.95f),W*.075f,H*.04f,W*.85f,H*.92f);
        DrawRect(Tint(Aqua),W*.075f,H*.04f,W*.85f,4*S);
        Text(P->Armory?TEXT("02   /   FEGYVERTÁR"):TEXT("01   /   IRÁNYÍTÁS"),.11,.075,Aqua,1.52);
        Text(P->Armory?TEXT("[P] BEÁLLÍTÁSOK"):TEXT("[TAB] FEGYVERTÁR"),.69,.085,Silver,.92);
        int Rows=P->Armory?Night::Sidearm:BindCount+4;
        for(int I=0;I<Rows;I++){
            float X=I>=Rows/2?.52f:.11f, Y=.18f+(I%(Rows/2))*.065f;
            bool Active=I==P->MenuRow;
            if(Active) DrawRect(Tint(0x29354F),W*(X-.01f),H*(Y-.007f),W*.38f,H*.054f);
            int C=Active?Aqua:0xDFE8FF;
            if(P->Armory){
                Text(FString::Printf(TEXT("%02d   %s"),I+1,Names[I]),X,Y,Night::Arsenal[I].color,.84);
                Text(Descriptions[I],X+.17f,Y,C,.78);
            }else{
                const TCHAR* Settings[]={TEXT("Érzékenység"),TEXT("Célzás szorzó"),TEXT("Fordított Y"),TEXT("Véres hatások")};
                Text(I<4?Settings[I]:Labels[I-4],X,Y,C,.95);
                FString Value;
                if(I<2) Value=FString::Printf(TEXT("<  %d%%  >"),FMath::RoundToInt(100*(I?P->ZoomSensitivity:P->Sensitivity)));
                else if(I<4) Value=(I==2?P->InvertY:P->Gore)?TEXT("BE"):TEXT("KI");
                else Value=P->Binding && Active?TEXT("Új gomb..."):P->Controls[I-4].ToString();
                if(I<2){
                    float Percent=((I?P->ZoomSensitivity:P->Sensitivity)-.1f)/(I?1.4f:3.9f);
                    DrawRect(Tint(Steel),.30f*W,(Y+.017f)*H,.16f*W,4*S);
                    DrawRect(Tint(Aqua),.30f*W,(Y+.017f)*H,.16f*W*Percent,4*S);
                    DrawRect(Tint(Amber),(.30f+.16f*Percent)*W-4*S,Y*H,8*S,.037f*H);
                    Text(FString::Printf(TEXT("%d%%"),FMath::RoundToInt(100*(I?P->ZoomSensitivity:P->Sensitivity))),.235f,Y,Amber,.83);
                }else Text(Value,X+.196f,Y,Active?Amber:Silver,.85);
            }
        }
        Text(P->Armory?TEXT("Kattints egy fegyverre"):TEXT("Kattints a sorra vagy húzd a csúszkát"),.11,.865,Silver,.83);
        if(P->Armory) Text(TEXT("[ G ]  M-8 PISZTOLY"),.42,.865,Amber,.94);
        if(!P->Armory) Text(TEXT("[ ALAPHELYZET ]"),.47,.865,Amber,.9);
        DrawRect(Tint(0x13404B),.70f*W,.847f*H,.19f*W,.065f*H);
        Text(TEXT("VISSZA"),.755,.862,Aqua,1);
        return;
    }
    if(!P->Started || P->HP<=0 || P->Won || P->PauseMenu){
        DrawRect(FLinearColor(.003f,.006f,.018f,.84f),.048f*W,.18f*H,.56f*W,.62f*H);
        DrawRect(Tint(Rose),.048f*W,.18f*H,.006f*W,.62f*H);
        Text(TEXT("PLASMA CITY    //    VOLT 09"),.08,.24,Aqua,1.45);
        Text(P->Won?TEXT("CLUB CLEAR"):P->HP<=0?TEXT("SIGNAL LOST"):P->PauseMenu?TEXT("PAUSED"):TEXT("OVERKILL"),.08,.31,0xFFFFFF,3.8);
        Text(TEXT("[TAB] FEGYVERTÁR"),.08,.47,Amber,1.03);
        Text(TEXT("[P] IRÁNYÍTÁS"),.32,.47,Aqua,1.03);
        Text(TEXT("Q / E KIHAJOLÁS    B CSOPORT    F LÁMPA"),.08,.54,Silver,.95);
        Text(TEXT("K BLOOD    F5 RESET    F10 EXIT"),.08,.59,Silver,.95);
        Text(P->HP<=0||P->Won?TEXT("[ R ]   RESTART"):P->PauseMenu?TEXT("[ P ]   RETURN"):TEXT("[ ENTER ]   DROP IN"),.08,.69,Aqua,1.5);
        return;
    }
    V Loc=P->GetActorLocation();
    int SectorId=Night::Sector(Loc.X);
    if(P->Black[SectorId]) Text(TEXT("BLACKOUT"),.04,.134,Aqua,.83);
    if(P->Bonus>0) Text(TEXT("DASH  x2.8"),.04,.174,Amber,.84);
    if(Loc.X>6300 && P->ArmourState.hull>0){
        Text(TEXT("T-91    /    BASTION"),.395,.048,Amber,1.05);
        DrawRect(Tint(Ink),.36*W,.09*H,.28*W,8*S);
        DrawRect(Tint(Rose),.36*W,.09*H,.28*W*P->ArmourState.hull/1400,8*S);
        if(P->Locked) Text(TEXT("!   KITÉRÉS   !"),.442,.26,Rose,1.3);
        if(P->ArmourState.jam>0) Text(TEXT("TORONY BLOKKOLVA"),.42,.12,Aqua,.86);
        else if(P->ArmourState.tracks<=0) Text(TEXT("LÁNCTALP SÉRÜLT"),.42,.12,Amber,.86);
    }else if(!P->Left && P->Wave==Night::Waves && P->ArmourState.hull>0)
        Text(TEXT("CARGO 77   >   T-91"),.39,.14,Amber,1.1);
    Text(Loc.X>6500?TEXT("IRON BASIN"):Loc.X<2100?TEXT("VOLT 09"):Loc.Z>780?TEXT("SKYLINE   /   03"):TEXT("CARGO 77"),.04,.094,Amber,.85);
    Text(FString::Printf(TEXT("WAVE     /     %d OF 5     /     %d HOSTILES"),P->Wave,P->Left),.04,.05,Aqua,1.1);
    if(P->Left>0 && P->Left<=2){
        for(const auto& Bot:P->Enemies) if(!Bot.Retired){
            V Gap=Bot.Pos-Loc;
            double Bearing=FMath::DegreesToRadians(Gap.Rotation().Yaw-P->GetActorRotation().Yaw);
            float PX=float(.5*W+FMath::Sin(Bearing)*.24*H);
            float PY=float(.5*H-FMath::Cos(Bearing)*.24*H);
            DrawRect(Tint(Rose),PX-3*S,PY-3*S,6*S,6*S);
            Text(FString::Printf(TEXT("%dm %s"),int(Gap.Size()/100),Gap.Z>160?TEXT("^"):Gap.Z<-260?TEXT("v"):TEXT("")),(PX+9*S)/W,(PY-9*S)/H,Amber,.75);
        }
    }
    Text(FString::Printf(TEXT("%06d    x%d"),P->Score,P->ComboTime>0?P->Combo:1),.79,.05,Amber,1.3);
    Text(FString::Printf(TEXT("%03d    /    %s"),int(P->HP),P->Dash<=0?TEXT("DASH"):TEXT("...")),.04,.875,0xFFFFFF,1.4);
    DrawRect(Tint(Rose),.04*W,.93*H,.22*W*P->HP/100,7*S);
    int Slot=P->Load.slot;
    Text(FString::Printf(TEXT("%02d   %s"),Slot+1,Names[Slot]),.74,.87,Night::Arsenal[Slot].color,1);
    Text(Slot==Night::Sidearm?TEXT("[ G ]   /   9 mm"):Slot<10?TEXT("A   /   01-10"):TEXT("B   /   11-20"),.74,.83,Silver,.79);
    if(P->LightOn) Text(TEXT("LIGHT"),.04,.835,Aqua,.79);
    if(P->KillFlash>0) Text(TEXT("KILL  +"),.47,.56,Rose,.97);
    Text(P->Load.reload>0?TEXT("RELOAD"):FString::FromInt(P->Load.rounds[P->Load.slot]),.74,.91,Aqua,1.52);
    DrawRect(Tint(Aqua),W*.5f-1.5f*S,H*.5f-1.5f*S,3*S,3*S);
    if(P->Flash>0) for(int X:{-1,1}) for(int Y:{-1,1})
        DrawLine(W*.5f+X*7*S,H*.5f+Y*7*S,W*.5f+X*15*S,H*.5f+Y*15*S,Tint(P->KillFlash>0?Rose:Amber),2*S);
    for(int I:{-1,1}){
        float Gap=(8+P->Kick*13-3*P->Aim)*S;
        auto Col=Tint(P->Flash>0?Rose:0xFFFFFF);
        DrawRect(Col,W*.5f+I*Gap-3*S,H*.5f-S,6*S,2*S);
        DrawRect(Col,W*.5f-S,H*.5f+I*Gap-3*S,2*S,6*S);
    }
}
