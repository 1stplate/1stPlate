import { ComingSoon } from "@/components/coming-soon";

export default function NutritionPage() {
  return (
    <ComingSoon
      title="Nutrition"
      icon="nutrition"
      intro="Food logging, macro targets and trend weight are the next phase of 1stplate. Until then, Fitness is where the work happens."
      planned={[
        { title: "Food search on open data", detail: "USDA FoodData Central and Open Food Facts" },
        { title: "Barcode scan, custom foods and recipes", detail: "Log what you actually eat, quickly" },
        { title: "Daily log and macro targets", detail: "Calories, protein, carbs and fat against your goals" },
        { title: "Weigh-ins and trend weight", detail: "With adaptive energy expenditure" },
        { title: "Import from MyFitnessPal and MacroFactor", detail: "Bring your history with you" },
      ]}
    />
  );
}
