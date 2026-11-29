import { ComingSoon } from "@/components/coming-soon";
import {
  CoachChatPreview,
  FoodLogPreview,
  FoodSearchPreview,
  ImportPreview,
  PhotoLogPreview,
  TargetsPreview,
  TrendWeightPreview,
} from "@/components/soon-previews";

export default function NutritionPage() {
  return (
    <ComingSoon
      title="Nutrition"
      icon="nutrition"
      intro="Food logging, macro targets and trend weight are the next phase of 1stPlate. Until then, Fitness is where the work happens."
      planned={[
        { title: "Daily food log", detail: "Meals, calories and macros for the day.", when: "now", preview: <FoodLogPreview /> },
        { title: "Macro and calorie targets", detail: "Set targets and see what's left.", when: "now", preview: <TargetsPreview /> },
        {
          title: "Food search, barcode scan and recipes",
          detail: "USDA and Open Food Facts, plus your own foods.",
          when: "next",
          preview: <FoodSearchPreview />,
        },
        { title: "Trend weight and expenditure", detail: "Your real trend, and what you burn.", when: "next", preview: <TrendWeightPreview /> },
        { title: "Import from MyFitnessPal and MacroFactor", detail: "Bring your history with you.", when: "later", preview: <ImportPreview /> },
        { title: "Nutrition coach", detail: "Ask about your eating and get suggestions.", when: "later", preview: <CoachChatPreview /> },
        { title: "Log a meal from a photo", detail: "Snap it, check it, save it.", when: "later", pro: true, preview: <PhotoLogPreview /> },
      ]}
    />
  );
}
