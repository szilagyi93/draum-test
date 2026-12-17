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
constexpr int Steel=0x34354C, Ink=0x16162A, Silver=0x9CA8B9, Wine=0x830F23;
FColor ClubRGB(int C) { return FColor((C>>16)&255,(C>>8)&255,C&255); }
FLinearColor Tint(int C) { return FLinearColor::FromSRGBColor(ClubRGB(C)); }
const TCHAR* Names[]={TEXT("KINETIC"),TEXT("INFERNO"),TEXT("BREACH"),TEXT("PRISM"),TEXT("FRAG"),TEXT("HAILSTORM"),TEXT("TRIPWIRE"),TEXT("LONGBOW"),TEXT("ARC"),TEXT("FROST"),TEXT("REAPER"),TEXT("WASP"),TEXT("BLACKOUT"),TEXT("SINGULARITY"),TEXT("RAZOR"),TEXT("NEEDLE"),TEXT("CYCLONE"),TEXT("HELLFIRE"),TEXT("TRIDENT"),TEXT("JUDGEMENT")};
const TCHAR* Descriptions[]={TEXT("Plazmagolyók"),TEXT("Lángszóró · utóégés"),TEXT("Duplacsövű sörétes"),TEXT("Folyamatos lézer"),TEXT("Pattanó kézigránát"),TEXT("Aknavető · magas ív"),TEXT("Tapadó közelségi akna"),TEXT("Átütő sínágyú"),TEXT("Láncvillám"),TEXT("Fagyasztó sorozat"),TEXT("Életerőt szív"),TEXT("Célkövető rakéta"),TEXT("EMP · területi bénítás"),TEXT("Gravitációs behúzás"),TEXT("Pattogó korong"),TEXT("Precíziós fejlövés"),TEXT("Hatcsövű gépágyú"),TEXT("Gyújtósörét"),TEXT("Háromágú sortűz"),TEXT("Nehéz robbanótöltet")};
enum { Hostile=Night::Count, Fleck, RayFX, Armed, Drop };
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
    Part->SetMaterial(0,Mat(Color,Style));
    Part->SetCollisionEnabled(Solid?ECollisionEnabled::QueryAndPhysics:ECollisionEnabled::NoCollision);
    Part->SetCollisionResponseToAllChannels(ECR_Block);
    Part->SetGenerateOverlapEvents(false);
    Part->SetCastShadow(false);
    Part->SetRelativeTransform(FTransform(Rot,P,Size/100.0));
    Part->RegisterComponent();
    return Part;
}
void AFoundryRunner::Trim(V P,V Size,int32 Color,int32 Style,FRotator Rot){
    auto*& Group=Batches.FindOrAdd(int64(Style)*0x1000000+Color);
    if(!Group){
        Group=NewObject<UInstancedStaticMeshComponent>(Stage);
        Group->SetupAttachment(Stage->GetRootComponent());
        Group->SetStaticMesh(Cube);
        Group->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Group->SetCastShadow(false);
        Group->SetMaterial(0,Mat(Color,Style));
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
        L->SetIntensity(Power);
        L->SetAttenuationRadius(Radius);
        L->SetCastShadows(false);
        L->RegisterComponent();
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
        Block(V(S*2070,0,560),V(60,3200,1180),Ink);
        Block(V(0,S*1570,560),V(4200,60,1180),Steel);
        // Long ramps run up to both side balconies. Keep a clear lane beside them.
        Block(V(-1100,S*1180,191),V(1167,410,36),Steel,FRotator(21.3f,0,0));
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

void AFoundryRunner::Equip(){
    for(auto* Part:ViewParts) Part->DestroyComponent();
    ViewParts.Reset();
    int I=Load.slot, C=Night::Arsenal[I].color;
    bool Double=I==Night::Breach || I==Night::Hellfire;
    auto Add=[&](V P,V D,int Color,int Style=0){
        ViewParts.Add(Piece(Grip,P,D,Color,Style));
    };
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
    auto* Mark=Piece(Stage->GetRootComponent(),H.ImpactPoint+V(0,0,2),V(95,65,2),Red?Wine:Ink,1,false,FRotator(0,Dice.FRand()*180,0),true);
    Marks.Add(Mark);
    while(Marks.Num()>96){Marks[0]->DestroyComponent();Marks.RemoveAt(0);}
}
void AFoundryRunner::Detail(FStreetTarget& Bot,int Color){
    // Armour remains attached when the parent goes into physics simulation.
    double K=Bot.Kind==2?1.32:1;
    auto Plate=[&](int Id,V Offset,V D,int C,int Style=0,bool Round=false, float Pitch=0){
        auto* Base=Bot.Pieces[Id];
        auto* Deco=Piece(Stage->GetRootComponent(),Bot.Pos+Offset*K,D*K,C,Style,false,FRotator(Pitch,0,0),Round);
        Deco->AttachToComponent(Base,FAttachmentTransformRules::KeepWorldTransform);
    };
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
    for(int I=0;I<Amount && Shots.Num()<260;I++){
        V Flow=Direction.GetSafeNormal()*Dice.FRandRange(120.f,560.f)+Dice.VRand()*390+V(0,0,210);
        double Size=Dice.FRandRange(2.f,8.f);
        auto* Dot=Piece(Stage->GetRootComponent(),At,V(Size*1.9,Size,Size),I%3?Wine:0xED102A,1,false,Flow.Rotation(),true);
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
    Bot.Wound=1.6f;
}
void AFoundryRunner::SpawnWave(){
    ++Wave;
    Left=Night::WaveSize(Wave);
    for(int I=0;I<Left;I++){
        auto& B=Enemies.AddDefaulted_GetRef();
        B.Kind=(Wave==3 && I==0)?2:((I+Wave)%2);
        B.State.life=B.Kind==2?465:B.Kind==1?95:70;
        B.Phase=I*1.41f;
        B.Pos=V(1080-(I/2)*310,(I%2?1:-1)*(150+I*38),4);
        if(I==3) B.Pos=V(710,1120,404);
        B.Speed=B.Kind==0?355:B.Kind==1?150:225;
        B.Timer=.7f+I*.38f;
        int C=B.Kind==2?Amber:B.Kind==1?Lilac:Rose;
        auto Body=[&](V Size,int Col,int Style=0,bool Rounded=false){
            auto* P=Piece(Stage->GetRootComponent(),B.Pos,Size*(B.Kind==2?1.32:1.0),Col,Style,true,FRotator::ZeroRotator,Rounded);
            P->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
            P->SetCollisionResponseToAllChannels(ECR_Ignore);
            P->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);
            B.Pieces.Add(P);
        };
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
void AFoundryRunner::Kill(FStreetTarget& Bot,V Force){
    --Left;
    KillFlash=.36f;
    Spray(Bot.Pos+V(0,0,121),Force,42);
    if(Gore) for(int I=0;I<4;I++) Scorch(Bot.Pos+V(Dice.FRandRange(-83.f,83.f),Dice.FRandRange(-83.f,83.f),53),true);
    Combo=ComboTime>0?Combo+1:1;
    Score+=100*Combo;
    ComboTime=3;
    if(HP>0) HP=FMath::Min(100.f,HP+8);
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
    if(!Left){ Delay=3.5f; Won=Wave==3 && HP>0; }
}
void AFoundryRunner::HurtPlayer(float Damage){
    if(HP<=0 || Dash>1.55f || Won) return;
    HP=FMath::Max(0.f,HP-Damage);
    Hurt=.35f;
    Tone(68,.27f,.6f,.37f);
}
void AFoundryRunner::StepEnemies(float Dt){
    for(auto& B:Enemies){
        if(B.State.life<=0) continue;
        if(B.State.Step(Dt)){ Kill(B,V(0,0,220)); continue; }
        if(B.State.burn>0 && Dice.FRand()<Dt*13) Sparks(B.Pos+V(0,0,120),Amber,4);
        B.Wound-=Dt;
        if(B.Wound>0 && Dice.FRand()<Dt*16) Spray(B.Pos+V(0,0,101),V::UpVector,2);
        B.Freeze-=Dt;
        if(B.Freeze>0) continue;
        B.Timer-=Dt;
        B.Stun-=Dt;
        V To=GetActorLocation()-B.Pos;
        double Dist=To.Size2D();
        V Dir=To.GetSafeNormal2D();
        V Side=V::CrossProduct(V::UpVector,Dir);
        V Eye=B.Pos+V(0,0,142);
        FCollisionQueryParams Q(NAME_None,false,this);
        for(auto* Part:B.Pieces) if(Part) Q.AddIgnoredComponent(Part);
        FHitResult Cover;
        bool Blocked=GetWorld()->LineTraceSingleByChannel(Cover,Eye,Eyes->GetComponentLocation(),ECC_Visibility,Q);
        bool Rush=B.Kind==0 || !B.Pieces[17];
        int LostLegs=int(!B.Pieces[4])+int(!B.Pieces[10]);
        bool Moving=Dist>(Rush?103:660) || Blocked;
        V Move=Moving?Dir:Side*FMath::Sin(Clock*1.7f+B.Phase)*.55;
        if(Blocked && Cover.Distance<150) Move=Side*(B.Phase>3?1:-1);
        if(B.Stun>0) Move=V::ZeroVector;
        // A separate short sweep keeps rushing guards outside solid cover.
        V Offset=(Move*(B.Speed*(1-.41*LostLegs))+B.Knock)*Dt;
        FHitResult H;
        auto* World=GetWorld();
        if(!World->SweepSingleByChannel(H,Eye-V(0,0,65),Eye-V(0,0,65)+Offset,FQuat::Identity,ECC_Visibility,FCollisionShape::MakeSphere(31),Q)) B.Pos+=Offset;
        B.Knock*=FMath::Max(0.f,1-7*Dt);
        if(World->LineTraceSingleByChannel(H,B.Pos+V(0,0,43),B.Pos-V(0,0,700),ECC_Visibility,Q))
            B.Pos.Z=FMath::Max(B.Pos.Z-800*Dt,H.ImpactPoint.Z+3);
        float Scale=B.Kind==2?1.32f:1.f;
        float Sink=LostLegs*25.f;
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
        Pose(0,0,0,113);Pose(1,3,0,165);Pose(2,20,0,166);Pose(3,0,0,84);
        for(int S:{-1,1}){
            int J=S<0?4:10;
            Pose(J,S*Stride*.34,S*16,63,-S*Stride);
            Pose(J+1,S*Stride*.8,S*16,28,-S*Stride*.4);
            Pose(J+2,S*Stride+7,S*16,10);
            Pose(J+3,4+S*Swing*.3,S*39,121,15+S*Swing);
            Pose(J+4,23+S*Swing*.6,S*34,107,S*Swing);
            Pose(J+5,0,S*39,142);
        }
        Pose(16,21,0,124); Pose(17,45,29,111);
        if(!Blocked && B.Timer<=0 && B.Stun<=0){
            if(Rush){
                if(Dist<137 && FMath::Abs(To.Z)<180){ HurtPlayer(12); B.Timer=.95f; }
            }else{
                V M=B.Pos+V(0,0,115)+Dir*74;
                V Vel=(Eyes->GetComponentLocation()-M).GetSafeNormal()*(B.Kind==2?1660:1250);
                auto* Orb=Piece(Stage->GetRootComponent(),M,V(23),Rose,3,false,FRotator::ZeroRotator,true);
                Shots.Add({M,Vel,3,0,B.Kind==2?10.f:7.f,Hostile,Orb});
                B.Timer=B.Kind==2?.44f:1.55f;
            }
        }
    }
}

void AFoundryRunner::Smash(FClubProp& Item,V Force){
    V P=Item.Part->GetComponentLocation();
    Item.State.life=0;
    Broken++;
    if(Item.Fuel) Item.Part->DestroyComponent();
    else Debris(Item.Part,Force);
    Item.Part=nullptr;
    Sparks(P,Item.Fuel?Amber:Aqua,Item.Fuel?35:6);
    if(Item.Fuel) Tanks.Add(P);
}
void AFoundryRunner::Impact(FClubShot& Shot,const FHitResult& H){
    V At=H.ImpactPoint;
    int W=Shot.Kind;
    V Force=Shot.Vel.GetSafeNormal()*(270+Night::Arsenal[W].kick*590);
    bool Flame=W==Night::Inferno || W==Night::Hellfire;
    auto* Part=H.GetComponent();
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
        Spray(At,Force,Head?16:6);
        int L=Night::Limb(Id);
        if(B.State.Hit(Shot.Damage*(Head?(W==Night::Needle?5.f:2.45f):1.f),Flame)) Kill(B,Force);
        else if(L>=0 && (B.Limbs[L]-=Shot.Damage*(W==Night::Breach?2.f:1.f))<=0)
            Sever(B,L,Force);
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
            for(auto& B:Enemies) if(B.State.life>0){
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
            bool Hit=GetWorld()->LineTraceSingleByChannel(H,S.Pos,Next,ECC_Visibility,Q);
            if(S.Kind==Hostile){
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
                        if(Marks.Num()>=96){ Marks[0]->DestroyComponent(); Marks.RemoveAt(0); }
                        auto* Spot=Piece(Stage->GetRootComponent(),H.ImpactPoint+H.ImpactNormal*.65,V(1.7,18,11),Wine,1,false,H.ImpactNormal.Rotation(),true);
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
    int I=Load.slot;
    auto Def=Night::Arsenal[I];
    V Eye=Eyes->GetComponentLocation(), Fwd=Eyes->GetForwardVector();
    V Tip=Grip->GetComponentLocation()+Grip->GetForwardVector()*79;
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
        auto* Orb=Piece(Stage->GetRootComponent(),Tip,Shape,Def.color,3,false,FRotator::ZeroRotator,true);
        float Life=I==Night::Inferno?.57f:I==Night::Frag?1.32f:2.6f;
        Shots.Add({Tip,Dir*Def.speed,Life,Def.gravity,Def.damage,I,Orb});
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
        Sensitivity=FMath::Clamp(Sensitivity,.1f,4.f);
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
    if(Binding){
        if(Press(EKeys::P)||Press(EKeys::Escape)){ Binding=false; return true; }
        TArray<FKey> Keys;
        EKeys::GetAllKeys(Keys);
        for(const auto& Key:Keys){
            if(Key.IsGamepadKey() || Key==EKeys::MouseX || Key==EKeys::MouseY || Key==EKeys::MouseWheelAxis || !Press(Key)) continue;
            if(Key==EKeys::Tab || Key==EKeys::K || Key==EKeys::F5 || Key==EKeys::F10 || Key==EKeys::Enter || Key==EKeys::BackSpace) continue;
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
        else { PauseMenu=true; Armory=WantArmory; MenuRow=Armory?Load.slot:0; }
        return true;
    }
    if(!PauseMenu) return false;
    int Rows=Armory?Night::Count:BindCount+4;
    int Vertical=int(Press(EKeys::Down)||Press(EKeys::MouseScrollDown))-int(Press(EKeys::Up)||Press(EKeys::MouseScrollUp));
    int Horizontal=int(Press(EKeys::Right))-int(Press(EKeys::Left));
    MenuRow=(MenuRow+Rows+Vertical+(Armory?10*Horizontal:0))%Rows;
    if(Armory){
        if(Press(EKeys::Enter)){ Load.Select(MenuRow); Equip(); PauseMenu=false; }
        return true;
    }
    if(Press(EKeys::BackSpace)){
        Controls=Defaults(); Sensitivity=1; ZoomSensitivity=.57f; InvertY=false; Preferences(true);
    }else if(MenuRow<4 && (Horizontal || Press(EKeys::Enter))){
        if(MenuRow==0) Sensitivity=FMath::Clamp(Sensitivity+.05f*Horizontal,.1f,4.f);
        if(MenuRow==1) ZoomSensitivity=FMath::Clamp(ZoomSensitivity+.05f*Horizontal,.1f,1.5f);
        if(MenuRow==2) InvertY=!InvertY;
        if(MenuRow==3) Gore=!Gore;
        Preferences(true);
    }else if(MenuRow>=4 && Press(EKeys::Enter)) Binding=true;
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
    if(HP>0 && !Won && HandleMenu(PC)) return;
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
    if(!Started && (Press(EKeys::Enter) || Press(Controls[FireKey]))) { Started=true; Delay=1; }
    if(!Started) return;
    if(!Left && (Delay-=Dt)<=0) SpawnWave();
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
    Dash-=Dt;
    if(Press(Controls[DashKey]) && Dash<=0){ LaunchCharacter((Axis.IsNearlyZero()?GetActorForwardVector():Axis.GetSafeNormal())*1670,true,false);Dash=1.8f; }
    int Choice=Load.slot;
    if(Press(Controls[BankKey])) Choice=Night::Cycle(Choice,10);
    if(Press(Controls[NextKey])) Choice=Night::Cycle(Choice,1);
    if(Press(Controls[PrevKey])) Choice=Night::Cycle(Choice,-1);
    for(int N=0;N<10;N++) if(Press(Digits[N])) Choice=(Choice/10)*10+N;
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
    if(Held(Controls[FireKey])) Fire();
    Muzzle->SetIntensity(22000*Kick*Kick);
    StepShots(Dt);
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
        int Rows=P->Armory?Night::Count:BindCount+4;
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
                Text(Value,X+.196f,Y,Active?Amber:Silver,.85);
            }
        }
        Text(P->Armory?TEXT("Nyilak   /   Enter: kiválasztás     TAB: vissza"):
            TEXT("Nyilak: módosítás    Enter: új gomb    Backspace: alaphelyzet    P: vissza"),.11,.865,Amber,.89);
        return;
    }
    if(!P->Started || P->HP<=0 || P->Won || P->PauseMenu){
        DrawRect(FLinearColor(.003f,.006f,.018f,.84f),.048f*W,.18f*H,.56f*W,.62f*H);
        DrawRect(Tint(Rose),.048f*W,.18f*H,.006f*W,.62f*H);
        Text(TEXT("PLASMA CITY    //    VOLT 09"),.08,.24,Aqua,1.45);
        Text(P->Won?TEXT("CLUB CLEAR"):P->HP<=0?TEXT("SIGNAL LOST"):P->PauseMenu?TEXT("PAUSED"):TEXT("OVERKILL"),.08,.31,0xFFFFFF,3.8);
        Text(TEXT("[TAB] FEGYVERTÁR    /    [P] IRÁNYÍTÁS"),.08,.47,Amber,1.08);
        Text(TEXT("Q / E KIHAJOLÁS    B CSOPORT    F LÁMPA"),.08,.54,Silver,.95);
        Text(TEXT("K BLOOD    F5 RESET    F10 EXIT"),.08,.59,Silver,.95);
        Text(P->HP<=0||P->Won?TEXT("[ R ]   RESTART"):P->PauseMenu?TEXT("[ P ]   RETURN"):TEXT("[ ENTER ]   DROP IN"),.08,.69,Aqua,1.5);
        return;
    }
    Text(FString::Printf(TEXT("VOLT 09     /     %d OF 3     /     %d HOSTILES"),P->Wave,P->Left),.04,.05,Aqua,1.1);
    Text(FString::Printf(TEXT("%06d    x%d"),P->Score,P->ComboTime>0?P->Combo:1),.79,.05,Amber,1.3);
    Text(FString::Printf(TEXT("%03d    /    %s"),int(P->HP),P->Dash<=0?TEXT("DASH"):TEXT("...")),.04,.875,0xFFFFFF,1.4);
    DrawRect(Tint(Rose),.04*W,.93*H,.22*W*P->HP/100,7*S);
    int Slot=P->Load.slot;
    Text(FString::Printf(TEXT("%02d   %s"),Slot+1,Names[Slot]),.74,.87,Night::Arsenal[Slot].color,1);
    Text(Slot<10?TEXT("A   /   01-10"):TEXT("B   /   11-20"),.74,.83,Silver,.79);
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
