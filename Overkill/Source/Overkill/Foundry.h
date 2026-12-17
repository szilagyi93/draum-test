#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "InputCoreTypes.h"
#include "ArenaRules.h"
#include "Foundry.generated.h"

class UCameraComponent;
class UStaticMeshComponent;
class UMaterialInterface;
class UInstancedStaticMeshComponent;
class UPointLightComponent;
class USpotLightComponent;

struct FStreetTarget {
    Night::Heat State;
    FVector Pos, Knock=FVector::ZeroVector;
    float Timer=0, Phase=0, Speed=0, Stun=0;
    int Kind=0, Gang=0;
    FVector Home=FVector::ZeroVector;
    bool Human=false;
    int Skin=0, Burst=0;
    float Hide=0, Decision=0, SideBias=1, Advance=0;
    FVector Refuge=FVector::ZeroVector;
    Night::Injury Injury;
    bool Retired=false;
    int Task=0;
    float Suppression=0, Peek=0;
    Night::Tactics Brain;
    Night::Windup Tell;
    bool Sniper=false, PatrolUnit=false;
    float Lunge=0, TraceWait=0;
    FVector StrikeLine=FVector::ZeroVector;
    FVector Sidestep=FVector::ZeroVector, Watch=FVector::ZeroVector;
    float Tagged=0, Flinch=0;
    FVector LastSeen=FVector::ZeroVector;
    float Freeze=0, Wound=0;
    TArray<UStaticMeshComponent*> Pieces;
};
struct FClubProp {
    Night::Heat State;
    UStaticMeshComponent* Part=nullptr;
    bool Fuel=false;
    bool Glass=false;
};
struct FClubShot {
    FVector Pos, Vel;
    float Life, Gravity, Damage;
    int Kind;
    UStaticMeshComponent* Mesh;
    int Bounces=0, Dye=0;
    bool Blade=false;
};

UCLASS()
class AFoundryMode : public AGameModeBase {
    GENERATED_BODY()
public:
    AFoundryMode();
    virtual AActor* ChoosePlayerStart_Implementation(AController* Player) override;
};

UCLASS()
class AFoundryHud : public AHUD {
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};

UCLASS()
class AFoundryRunner : public ACharacter {
    GENERATED_BODY()
public:
    AFoundryRunner();
    virtual void BeginPlay() override;
    virtual void Tick(float Dt) override;
    Night::Loadout Load;
    float HP=100, Flash=0, Hurt=0, ComboTime=0, Dash=0, Clock=0, Delay=0, Aim=0, Kick=0;
    int Wave=0, Score=0, Combo=0, Left=0, Broken=0;
    bool Won=false, Gore=true, PauseMenu=false, Started=false;
    float Lean=0, Sensitivity=1.8f, ZoomSensitivity=.57f, Recoil=0, KillFlash=0;
    bool InvertY=false, Binding=false, Armory=false, LightOn=false;
    int MenuRow=0, DragRow=-1;
    bool CursorMode=false, SuppressShot=false;
    float PointerX=-1, PointerY=-1;
    TArray<FKey> Controls;
private:
    friend class AFoundryHud;
    UPROPERTY() TObjectPtr<USpotLightComponent> Torch;
    void Preferences(bool Write);
    bool HandleMenu(APlayerController* PC);
    void Beam(FVector From,FVector To,int Color,float Width);
    void Detonate(FVector At,int Slot);
    void Spray(FVector At,FVector Direction,int Amount);
    void Sever(FStreetTarget& Bot,int Limb,FVector Force);
    void Detail(FStreetTarget& Bot,int Color);
    void Report(int Slot);
    TMap<uint64,TWeakObjectPtr<UInstancedStaticMeshComponent>> PigmentBatches;
    void PaintBurst(const FHitResult& Hit,FVector Flight,int Dye);
    UPROPERTY() TObjectPtr<UCameraComponent> Eyes;
    UPROPERTY() TObjectPtr<USceneComponent> Grip;
    UPROPERTY() TObjectPtr<UStaticMesh> Cube;
    UPROPERTY() TObjectPtr<UStaticMesh> Ball;
    UPROPERTY() TObjectPtr<UPointLightComponent> Muzzle;
    UPROPERTY() TArray<TObjectPtr<UMaterialInterface>> Bases;
    UPROPERTY() TMap<int64,TObjectPtr<UMaterialInterface>> Paint;
    TMap<int64,UInstancedStaticMeshComponent*> Batches;
    AActor* Stage=nullptr;
    TArray<FStreetTarget> Enemies;
    TArray<FClubProp> Props;
    TArray<FClubShot> Shots;
    TArray<UStaticMeshComponent*> ViewParts;
    TArray<UStaticMeshComponent*> Spares;
    TArray<UStaticMeshComponent*> Marks;
    TArray<UStaticMeshComponent*> Lasers;
    TArray<FVector> Tanks;
    FRandomStream Dice{2091};
    float Beat=0;
    int Note=0;
    UMaterialInterface* Mat(int32 Color,int32 Style);
    UStaticMeshComponent* Piece(USceneComponent* Parent,FVector P,FVector Size,int32 Color,int32 Style=0,bool Solid=false,FRotator Rot=FRotator::ZeroRotator,bool Round=false);
    void Trim(FVector P,FVector Size,int32 Color,int32 Style=0,FRotator Rot=FRotator::ZeroRotator);
    Night::District MapGrid;
    float RouteTime=0;
    bool Survey=true;
    struct LampUnit {
        UPointLightComponent* Bulb;
        UStaticMeshComponent* Lens;
        int Zone;
        bool Fuse;
    };
    struct LitPiece {
        TWeakObjectPtr<UStaticMeshComponent> MeshRef;
        int Color, Style;
        bool Dark;
    };
    TArray<LampUnit> Lamps;
    TArray<LitPiece> Neons;
    TArray<USceneComponent*> Signs;
    TArray<int> WingSteps[2];
    TMap<uint32,TMap<FIntVector,TWeakObjectPtr<UPointLightComponent>>> PigmentLights;
    void PreserveDye(USceneComponent* Surface);
    void MeatImpact(FStreetTarget& Bot,FVector Point,FVector Direction,bool Heavy);
    void Shred(float Dt,bool Held);
    void RhythmHit();
    Night::Rhythm Rhythm;
    float SawSpin=0, SawDelay=0, SawBuzz=0, Pulse=0, HitStop=0, Carnage=0;
    bool Cutting=false;
    USceneComponent* DiscRoot=nullptr;
    FVector WingGoal[2]={FVector::ZeroVector,FVector::ZeroVector};
    float SearchPhase=0;
    bool Black[4]={};
    float NoiseTime=0, ScanTime=0, Bonus=0;
    FVector Contact=FVector::ZeroVector;
    int PreviousSlot=0;
    void SwitchOff(int Index);
    void UpdateLight();
    void CountOut(FStreetTarget& Bot);
    void BuildTank();
    void StepTank(float Dt);
    void DamageTank(float Amount,int Region);
    Night::Armour ArmourState;
    USceneComponent* Chassis=nullptr;
    USceneComponent* TurretMount=nullptr;
    TMap<UPrimitiveComponent*,int> HullParts;
    float CannonDelay=2.8f, PatrolDir=1;
    FVector LockedAim=FVector::ZeroVector;
    bool Locked=false;
    void UpdateRoutes(float Dt);
    void Build();
    void Equip();
    bool Zero=true;
    struct Walker {
        FStreetTarget Rig;
        FVector StopA,StopB;
        float Phase=0, Rest=0, Panic=0;
        bool Reverse=false;
    };
    struct ZeroLamp {
        TWeakObjectPtr<class UProceduralMeshComponent> Surface;
        int Dye;
        bool Off;
    };
    TArray<ZeroLamp> ZeroGlow;
    TArray<Walker> Locals;
    TArray<UStaticMeshComponent*> SkyTraffic;
    TArray<UStaticMeshComponent*> RainLines;
    Night::Watch Dispatch;
    float SirenWait=0, CityTime=0, Greeting=0, FriendlyCD=0;
    bool PatrolPending=false;
    int Nearby=-1;
    int Witnesses=0;
    void Sculpt(UStaticMeshComponent* Proxy,int PartId,int Variant,int Cloth,int Accent,int SkinTone,float ScaleFactor);
    void Dress(FStreetTarget& Unit,int Variant,int Cloth,int Accent);
    void BuildZero();
    void StepZero(float Dt);
    bool City=true, RivalDamage=false, Spotter=false;
    Night::Turf Turf;
    Night::Mortar Mortar;
    FVector FuseAt=FVector::ZeroVector, Camp=FVector::ZeroVector;
    float PulseWait=0, RingWait=0;
    Night::Courier Freight;
    UStaticMeshComponent* DroneCore=nullptr;
    TArray<UStaticMeshComponent*> Spectrum;
    float GunTime=1, HeadPing=0, DroneFlash=0, ScopeAlert=0, RushAlert=0;
    void ClubLife(float Dt);
    void StreetTick(float Dt,bool TriggerArc);
    void SpawnWave();
    void StepEnemies(float Dt);
    void StepShots(float Dt);
    void Impact(FClubShot& Shot,const FHitResult& Hit);
    void Kill(FStreetTarget& Bot,FVector Force);
    void Smash(FClubProp& Item,FVector Force);
    void Debris(UStaticMeshComponent* Part,FVector Force);
    void Sparks(FVector Pos,int32 Color,int Count);
    void Scorch(FVector P,bool Red);
    void Tone(float Hz,float Seconds,float Gain,float Noise=0);
    void HurtPlayer(float Damage);
    void Fire();
};
