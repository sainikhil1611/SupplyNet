import SupplyNetTabBar from "@/components/SupplyNetTabBar";

export default function MainShellLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <SupplyNetTabBar />
      <div className="min-h-screen pt-[4rem] sm:pt-[4.25rem]">{children}</div>
    </>
  );
}
