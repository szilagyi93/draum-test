#include "Foundry.h"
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
const TCHAR* Names[]={TEXT("K-36   /   KINETIC"),TEXT("F-90   /   INFERNO"),TEXT("DB-2   /   BREACH")};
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
    Eyes->bUsePawnControlRotation=true;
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
    int I=Load.slot, C=I==0?Aqua:I==1?Amber:Rose;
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
        if(I==2){
            Add(V(60,S*4,1),V(48,7,7),Silver);
            Add(V(81,S*4,1),V(4,8,8),Ink);
        }
        if(I==1) Add(V(44,S*7,-1),V(30,4,10),Amber,1);
    }
    for(int K=0;K<7;K++) Add(V(19+K*3,0,6),V(1.7,10,1.3),Ink);
    if(I!=2){
        Add(V(59,0,0),V(34,8,8),Ink);
        for(int K=0;K<5;K++) Add(V(49+K*5,0,0),V(2,10,10),I==1?Amber:Steel,I==1?2:1);
        Add(V(75,0,0),V(3,10,10),C,2);
    }
    Add(V(46,0,7),V(1,1,3),C,3);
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
    if(Spares.Num()>88){Spares[0]->DestroyComponent();Spares.RemoveAt(0);}
}
void AFoundryRunner::Sparks(V Pos,int32 Color,int Count){
    for(int I=0;I<Count && Shots.Num()<290;I++){
        V Vel=Dice.VRand()*Dice.FRandRange(140.f,920.f)+V(0,0,210);
        auto* Dot=Piece(Stage->GetRootComponent(),Pos,V(9,2,2),Color,Color==Wine?1:3,false,Vel.Rotation());
        const float Lifetime = static_cast<float>(Dice.FRandRange(.12f,.46f));
        Shots.Add({Pos,Vel,Lifetime,1350.f,0.f,4,Dot});
    }
}
void AFoundryRunner::Scorch(V P,bool Red){
    FHitResult H;
    if(!GetWorld()->LineTraceSingleByChannel(H,P+V(0,0,6),P-V(0,0,480),ECC_Visibility,FCollisionQueryParams(NAME_None,false,this))) return;
    auto* Mark=Piece(Stage->GetRootComponent(),H.ImpactPoint+V(0,0,2),V(95,65,2),Red?Wine:Ink,1,false,FRotator(0,Dice.FRand()*180,0),true);
    Marks.Add(Mark);
    if(Marks.Num()>45){Marks[0]->DestroyComponent();Marks.RemoveAt(0);}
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
    }
    Tone(95,.65f,.7f,.13f);
}
void AFoundryRunner::Kill(FStreetTarget& Bot,V Force){
    --Left;
    Combo=ComboTime>0?Combo+1:1;
    Score+=100*Combo;
    ComboTime=3;
    if(HP>0) HP=FMath::Min(100.f,HP+8);
    for(auto* P:Bot.Pieces) if(P){
        if(Gore) Debris(P,Force+Dice.VRand()*240);
        else P->DestroyComponent();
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
        bool Rush=B.Kind==0;
        bool Moving=Dist>(Rush?103:660) || Blocked;
        V Move=Moving?Dir:Side*FMath::Sin(Clock*1.7f+B.Phase)*.55;
        if(Blocked && Cover.Distance<150) Move=Side*(B.Phase>3?1:-1);
        if(B.Stun>0) Move=V::ZeroVector;
        // A separate short sweep keeps rushing guards outside solid cover.
        V Offset=(Move*B.Speed+B.Knock)*Dt;
        FHitResult H;
        auto* World=GetWorld();
        if(!World->SweepSingleByChannel(H,Eye-V(0,0,65),Eye-V(0,0,65)+Offset,FQuat::Identity,ECC_Visibility,FCollisionShape::MakeSphere(31),Q)) B.Pos+=Offset;
        B.Knock*=FMath::Max(0.f,1-7*Dt);
        if(World->LineTraceSingleByChannel(H,B.Pos+V(0,0,43),B.Pos-V(0,0,700),ECC_Visibility,Q))
            B.Pos.Z=FMath::Max(B.Pos.Z-800*Dt,H.ImpactPoint.Z+3);
        float Scale=B.Kind==2?1.32f:1.f;
        float Stride=Moving?FMath::Sin(Clock*10+B.Phase)*23:0;
        auto Pose=[&](int Id,double X,double Y,double Z,float Pitch=0){
            if(auto* P=B.Pieces[Id]){
                FRotator Rot=Dir.Rotation(); Rot.Pitch=Pitch;
                P->SetWorldLocationAndRotation(B.Pos+(Dir*X+Side*Y+V(0,0,Z))*Scale,Rot);
            }
        };
        Pose(0,0,0,113);Pose(1,3,0,165);Pose(2,20,0,166);Pose(3,0,0,84);
        for(int S:{-1,1}){
            int J=S<0?4:10;
            Pose(J,S*Stride*.34,S*16,63,-S*Stride);
            Pose(J+1,S*Stride*.8,S*16,28,-S*Stride*.4);
            Pose(J+2,S*Stride+7,S*16,10);
            Pose(J+3,4,S*39,121,15);
            Pose(J+4,23,S*34,107);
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
                Shots.Add({M,Vel,3,0,B.Kind==2?10.f:7.f,3,Orb});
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
    V Force=Shot.Vel.GetSafeNormal()*(Shot.Kind==2?680:360);
    bool Flame=Shot.Kind==1;
    auto* Part=H.GetComponent();
    for(auto& B:Enemies){
        if(B.State.life<=0) continue;
        int Id=B.Pieces.IndexOfByPredicate([&](auto* M){ return M==Part; });
        if(Id==INDEX_NONE) continue;
        bool Head=Id==1 || Id==2;
        B.Knock=Force*.48;
        B.Stun=Shot.Kind==2?.27f:.065f;
        Flash=.13f;
        Sparks(At,Gore?Wine:Amber,7);
        if(B.State.Hit(Shot.Damage*(Head?2.45f:1.f),Flame)) Kill(B,Force);
        else if(Gore && Shot.Kind==2 && Id>=4 && Id<16){
            Debris(B.Pieces[Id],Force);
            B.Pieces[Id]=nullptr;
        }
        return;
    }
    for(auto& Item:Props) if(Item.Part && Item.Part==Part){
        if(Item.State.Hit(Shot.Damage,Flame)) Smash(Item,Force);
        break;
    }
    Sparks(At,Flame?Amber:Aqua,Flame?3:7);
}
void AFoundryRunner::StepShots(float Dt){
    for(int I=Shots.Num()-1;I>=0;--I){
        // Impacts may append particles. Never hold a reference across an impact.
        auto S=Shots[I];
        V Next=S.Pos+S.Vel*Dt;
        Next.Z=S.Pos.Z+Night::Fall(S.Vel.Z,S.Gravity,Dt);
        S.Vel.Z-=S.Gravity*Dt;
        S.Life-=Dt;
        bool Remove=S.Life<=0;
        FHitResult H;
        if(!Remove && S.Kind!=4){
            FCollisionQueryParams Q(NAME_None,false,this);
            if(S.Kind==3) for(auto& Bot:Enemies) for(auto* M:Bot.Pieces) if(M) Q.AddIgnoredComponent(M);
            bool Hit=GetWorld()->LineTraceSingleByChannel(H,S.Pos,Next,ECC_Visibility,Q);
            if(S.Kind==3){
                V Near=FMath::ClosestPointOnSegment(GetActorLocation(),S.Pos,Hit?H.ImpactPoint:Next);
                if(V::Dist2D(Near,GetActorLocation())<43 && FMath::Abs(Near.Z-GetActorLocation().Z)<95){
                    HurtPlayer(S.Damage); Remove=true;
                }
                if(Hit){ Sparks(H.ImpactPoint,Rose,4); Remove=true; }
            }else if(Hit){ Impact(S,H); Remove=true; }
        }
        if(Remove){
            S.Mesh->DestroyComponent();
            Shots.RemoveAtSwap(I);
        }else{
            S.Pos=Next;
            S.Mesh->SetWorldLocation(Next);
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
    V Goal=Eye+Fwd*2400;
    if(GetWorld()->LineTraceSingleByChannel(H,Eye,Goal,ECC_Visibility,Q)) Goal=H.ImpactPoint;
    for(int J=0;J<Count;J++){
        V Dir=Dice.VRandCone((Goal-Tip).GetSafeNormal(),Def.spread*(Aim>.5f?.62:1));
        auto* Orb=Piece(Stage->GetRootComponent(),Tip,V(I==1?13:7),I==0?Aqua:Amber,3,false,FRotator::ZeroRotator,true);
        Shots.Add({Tip,Dir*Def.speed,I==1?.52f:1.75f,Def.gravity,Def.damage,I,Orb});
    }
    Kick=I==2?1.f:I==1?.13f:.45f;
    Tone(I==2?86:I==1?130:190,I==2?.48f:.19f,I==1?.28f:.86f,I==1?.89f:.53f);
}
void AFoundryRunner::Tick(float DeltaSeconds){
    Super::Tick(DeltaSeconds);
    auto* PC=Cast<APlayerController>(GetController());
    if(!PC || !Stage) return;
    float Dt=FMath::Min(DeltaSeconds,.05f);
    auto Press=[PC](FKey Key){ return PC->WasInputKeyJustPressed(Key); };
    auto Held=[PC](FKey Key){ return PC->IsInputKeyDown(Key); };
    if(Press(EKeys::F10)){ PC->ConsoleCommand(TEXT("quit")); return; }
    if(Press(EKeys::F5) || ((HP<=0 || Won) && Press(EKeys::R))){
        UGameplayStatics::OpenLevel(this,FName(TEXT("/Engine/Maps/Entry"))); return;
    }
    if(Press(EKeys::P)) PauseMenu=!PauseMenu;
    if(Press(EKeys::K)) Gore=!Gore;
    if(HP<=0 || Won || PauseMenu) return;
    Clock+=Dt;
    for(int I=0;I<Lasers.Num();I++){
        FRotator Rot(-19+9*FMath::Sin(Clock+I),180+(I-4)*9+14*FMath::Sin(Clock*1.5+I*.2),0);
        Lasers[I]->SetWorldLocationAndRotation(V(1440,0,890)+Rot.Vector()*850,Rot);
    }
    if(!Started && (Press(EKeys::Enter) || Press(EKeys::LeftMouseButton))) { Started=true; Delay=1; }
    if(!Started) return;
    if(!Left && (Delay-=Dt)<=0) SpawnWave();
    float X,Y;
    PC->GetInputMouseDelta(X,Y);
    float Sens=Aim>.5f?.077f:.135f;
    auto Rot=PC->GetControlRotation();
    Rot.Yaw+=X*Sens;
    Rot.Pitch=FMath::Clamp(FRotator::NormalizeAxis(Rot.Pitch-Y*Sens),-82.f,82.f);
    PC->SetControlRotation(Rot);
    V Axis=GetActorForwardVector()*(int(Held(EKeys::W))-int(Held(EKeys::S)))+GetActorRightVector()*(int(Held(EKeys::D))-int(Held(EKeys::A)));
    GetCharacterMovement()->MaxWalkSpeed=Held(EKeys::LeftShift)?890:610;
    AddMovementInput(Axis.GetSafeNormal(),1);
    if(Press(EKeys::SpaceBar)) Jump();
    if(!Held(EKeys::SpaceBar)) StopJumping();
    Dash-=Dt;
    if(Press(EKeys::X) && Dash<=0){ LaunchCharacter((Axis.IsNearlyZero()?GetActorForwardVector():Axis.GetSafeNormal())*1670,true,false);Dash=1.8f; }
    if(Press(EKeys::One)||Press(EKeys::Two)||Press(EKeys::Three)){
        Load.Select(Press(EKeys::One)?0:Press(EKeys::Two)?1:2); Equip();
    }
    if(Press(EKeys::R)) Load.Fill();
    Load.Step(Dt);
    Flash=FMath::Max(0.f,Flash-Dt);
    ComboTime-=Dt;
    Hurt=FMath::Max(0.f,Hurt-Dt);
    Kick=FMath::Max(0.f,Kick-5*Dt);
    Aim=FMath::FInterpTo(Aim,Held(EKeys::RightMouseButton)&&Load.reload<=0?1:0,Dt,17);
    Eyes->SetFieldOfView(94-26*Aim);
    float Reload=Load.reload>0?FMath::Sin(PI*Load.reload/Night::Arsenal[Load.slot].reload):0;
    Grip->SetRelativeLocation(V(12-Kick*6,18*(1-Aim),-16+7*Aim-Reload*17+(1-Aim)*FMath::Sin(Clock*12)*Axis.Size()*.72));
    Grip->SetRelativeRotation(FRotator(6*Kick-Reload*30,0,Reload*29));
    if(Held(EKeys::LeftMouseButton)) Fire();
    Muzzle->SetIntensity(7500*Kick);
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
    if(!P->Started || P->HP<=0 || P->Won || P->PauseMenu){
        DrawRect(FLinearColor(.003f,.006f,.018f,.84f),.048f*W,.18f*H,.56f*W,.62f*H);
        DrawRect(Tint(Rose),.048f*W,.18f*H,.006f*W,.62f*H);
        Text(TEXT("PLASMA CITY    //    VOLT 09"),.08,.24,Aqua,1.45);
        Text(P->Won?TEXT("CLUB CLEAR"):P->HP<=0?TEXT("SIGNAL LOST"):P->PauseMenu?TEXT("PAUSED"):TEXT("OVERKILL"),.08,.31,0xFFFFFF,3.8);
        Text(TEXT("01   KINETIC      02   INFERNO      03   BREACH"),.08,.47,Amber,1.08);
        Text(TEXT("WASD   SHIFT   SPACE x2   X DASH    RMB AIM    R RELOAD"),.08,.54,Silver,.95);
        Text(TEXT("P MENU    K BLOOD    F5 RESET    F10 EXIT"),.08,.59,Silver,.95);
        Text(P->HP<=0||P->Won?TEXT("[ R ]   RESTART"):P->PauseMenu?TEXT("[ P ]   RETURN"):TEXT("[ ENTER ]   DROP IN"),.08,.69,Aqua,1.5);
        return;
    }
    Text(FString::Printf(TEXT("VOLT 09     /     %d OF 3     /     %d HOSTILES"),P->Wave,P->Left),.04,.05,Aqua,1.1);
    Text(FString::Printf(TEXT("%06d    x%d"),P->Score,P->ComboTime>0?P->Combo:1),.79,.05,Amber,1.3);
    Text(FString::Printf(TEXT("%03d    /    %s"),int(P->HP),P->Dash<=0?TEXT("DASH"):TEXT("...")),.04,.875,0xFFFFFF,1.4);
    DrawRect(Tint(Rose),.04*W,.93*H,.22*W*P->HP/100,7*S);
    Text(Names[P->Load.slot],.74,.87,Silver,1);
    Text(P->Load.reload>0?TEXT("RELOAD"):FString::FromInt(P->Load.rounds[P->Load.slot]),.74,.91,Aqua,1.52);
    for(int I:{-1,1}){
        float Gap=(8+P->Kick*13)*S;
        auto Col=Tint(P->Flash>0?Rose:0xFFFFFF);
        DrawRect(Col,W*.5f+I*Gap-3*S,H*.5f-S,6*S,2*S);
        DrawRect(Col,W*.5f-S,H*.5f+I*Gap-3*S,2*S,6*S);
    }
}
