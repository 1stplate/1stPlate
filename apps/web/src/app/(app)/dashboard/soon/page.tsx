import { ComingSoon } from "@/components/coming-soon";
import { ApiPreview, CalendarPreview, DashboardPreview, MobilePreview } from "@/components/soon-previews";

export default function DashboardSoonPage() {
  return (
    <ComingSoon
      title="Dashboard"
      eyebrow="Coming to 1stPlate"
      icon="dashboard"
      intro="What's planned across the whole app."
      primary={{ href: "/dashboard", label: "Back to Dashboard" }}
      planned={[
        { title: "Mobile app", detail: "iPhone and Android, with Apple Health and Health Connect.", when: "next", preview: <MobilePreview /> },
        { title: "One dashboard for everything", detail: "Training, food, sleep and weight on one screen.", when: "later", preview: <DashboardPreview /> },
        { title: "Plan on a calendar", detail: "Schedule meals and workouts.", when: "later", preview: <CalendarPreview /> },
        { title: "Public API and webhooks", detail: "Personal tokens for your own tools.", when: "later", preview: <ApiPreview /> },
      ]}
    />
  );
}
