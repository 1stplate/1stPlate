import { FitnessNav, FitnessSoonLink } from "@/components/fitness-nav";

export default function FitnessLayout({ children }: LayoutProps<"/fitness">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <FitnessNav />
      {children}
      <FitnessSoonLink />
    </div>
  );
}
