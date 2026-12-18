"use client";

import { ExpenditureCard } from "@/components/expenditure-card";
import { FoodDiary } from "@/components/food-diary";
import { PrimaryAction } from "@/components/primary-action";
import { RecipesCard } from "@/components/recipe-editor";
import { SupplementsCard } from "@/components/supplements-card";
import { TargetsSection } from "@/components/targets-section";
import { ErrorText, PageHeader } from "@/components/ui";
import { WaterCard } from "@/components/water-card";
import { useProfile } from "@/lib/profile";
import { requestLog } from "@/lib/quick-log";
import { useNutritionTarget } from "@/lib/water";

export default function NutritionPage() {
  const profile = useProfile();
  const target = useNutritionTarget();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Nutrition">
        <PrimaryAction label="Log food" onClick={() => requestLog("food")} />
      </PageHeader>
      <ErrorText>{(profile.isError || target.isError) && "Could not load nutrition. Reload to try again."}</ErrorText>
      {(profile.isPending || target.isPending) && <p className="text-sm text-muted">Loading…</p>}
      {profile.data && target.data && (
        <>
          <FoodDiary unit={profile.data.unitSystem} timeZone={profile.data.timezone} target={target.data} />
          <RecipesCard />
          <WaterCard unit={profile.data.unitSystem} timeZone={profile.data.timezone} />
          <SupplementsCard timeZone={profile.data.timezone} />
          <ExpenditureCard calorieTarget={target.data.energyKcal} />
          <TargetsSection target={target.data} unit={profile.data.unitSystem} />
        </>
      )}
    </div>
  );
}
