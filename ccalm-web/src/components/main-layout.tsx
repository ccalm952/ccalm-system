import { Suspense, useState } from "react";
import { Plus } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";

import { AppSidebar } from "@/components/app-sidebar";
import { HeaderPatientSearch } from "@/components/header-patient-search";
import { MakeupTodoButton } from "@/components/makeup-todo-button";
import { PageErrorBoundary } from "@/components/page-error-boundary";
import { Button } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { attendanceNavItemsFor } from "@/config/attendance-nav";
import { appointmentsNavItem } from "@/config/appointments-nav";
import { implantSubNavItems } from "@/config/implant-nav";
import { materialsSubNavItems } from "@/config/materials-nav";
import { orthodonticsNavItem } from "@/config/orthodontics-nav";
import { patientsSubNavItems } from "@/config/patients-nav";
import { reportsSubNavItems } from "@/config/reports-nav";
import { salaryNavItem } from "@/config/salary-nav";
import { warehouseNavItem } from "@/config/warehouse-nav";
import { workbenchNavItem } from "@/config/workbench-nav";
import { ROUTES } from "@/config/routes";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import { PatientFormDialog } from "@/pages/patients/patient-form-dialog";

export function MainLayout() {
  const { me } = useAuth();
  const location = useLocation();
  const attendanceItems = attendanceNavItemsFor(me);
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebar collapsible="offcanvas" />
      <SidebarInset>
        <header className="sticky top-0 z-40 flex min-h-14 shrink-0 items-center gap-2 border-b bg-background px-4 py-2">
          <div className="flex shrink-0 items-center gap-2">
            <SidebarTrigger className="size-9" />
            <NavigationMenu className="hidden 2xl:flex [&_[data-slot=navigation-menu-link]]:whitespace-nowrap [&_[data-slot=navigation-menu-trigger]]:whitespace-nowrap">
              <NavigationMenuList className="flex-nowrap">
                <NavigationMenuItem>
                  <NavigationMenuLink
                    render={<Link to={workbenchNavItem.url} />}
                  >
                    {workbenchNavItem.title}
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    render={<Link to={appointmentsNavItem.url} />}
                  >
                    {appointmentsNavItem.title}
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuTrigger>患者</NavigationMenuTrigger>
                  <NavigationMenuContent>
                    {patientsSubNavItems.map((item) => (
                      <NavigationMenuLink
                        className="w-62"
                        key={item.title}
                        render={<Link to={item.url} />}
                      >
                        {item.title}
                      </NavigationMenuLink>
                    ))}
                  </NavigationMenuContent>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuTrigger>考勤</NavigationMenuTrigger>
                  <NavigationMenuContent>
                    {attendanceItems.map((item) => (
                      <NavigationMenuLink
                        className="w-62"
                        key={item.title}
                        render={<Link to={item.url} />}
                      >
                        {item.title}
                      </NavigationMenuLink>
                    ))}
                  </NavigationMenuContent>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuTrigger>种植</NavigationMenuTrigger>
                  <NavigationMenuContent>
                    {implantSubNavItems.map((item) => (
                      <NavigationMenuLink
                        className="w-62"
                        key={item.title}
                        render={<Link to={item.url} />}
                      >
                        {item.title}
                      </NavigationMenuLink>
                    ))}
                  </NavigationMenuContent>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    render={<Link to={orthodonticsNavItem.url} />}
                  >
                    {orthodonticsNavItem.title}
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    render={<Link to={warehouseNavItem.url} />}
                  >
                    {warehouseNavItem.title}
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuTrigger>资料</NavigationMenuTrigger>
                  <NavigationMenuContent>
                    {materialsSubNavItems.map((item) => (
                      <NavigationMenuLink
                        className="w-62"
                        key={item.title}
                        render={<Link to={item.url} />}
                      >
                        {item.title}
                      </NavigationMenuLink>
                    ))}
                  </NavigationMenuContent>
                </NavigationMenuItem>
                {can(me, "report.view") ? (
                  <NavigationMenuItem>
                    <NavigationMenuTrigger>报表</NavigationMenuTrigger>
                    <NavigationMenuContent>
                      {reportsSubNavItems.map((item) => (
                        <NavigationMenuLink
                          className="w-62"
                          key={item.title}
                          render={<Link to={item.url} />}
                        >
                          {item.title}
                        </NavigationMenuLink>
                      ))}
                    </NavigationMenuContent>
                  </NavigationMenuItem>
                ) : null}
                {can(me, "staff.manage") ? (
                  <NavigationMenuItem>
                    <NavigationMenuLink
                      render={<Link to={ROUTES.staff.root} />}
                    >
                      人员管理
                    </NavigationMenuLink>
                  </NavigationMenuItem>
                ) : null}
                {can(me, "salary.view") ? (
                  <NavigationMenuItem>
                    <NavigationMenuLink
                      render={<Link to={ROUTES.salary.root} />}
                    >
                      {salaryNavItem.title}
                    </NavigationMenuLink>
                  </NavigationMenuItem>
                ) : null}
              </NavigationMenuList>
            </NavigationMenu>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 2xl:justify-center">
            {can(me, "patient.view") ? (
              <div className="min-w-0 flex-1 2xl:w-72 2xl:max-w-72 2xl:min-w-40 2xl:flex-initial">
                <HeaderPatientSearch />
              </div>
            ) : null}
            {can(me, "patient.edit") ? (
              <Button
                type="button"
                variant="outline"
                className="max-md:size-8 max-md:px-0"
                onClick={() => setCreateOpen(true)}
              >
                <Plus className="size-3.5" />
                <span className="max-md:hidden">新增患者</span>
              </Button>
            ) : null}
          </div>
          <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
            <MakeupTodoButton />
          </div>
        </header>
        <div className="flex min-w-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center bg-background">
                <Spinner className="size-8 opacity-60" />
              </div>
            }
          >
            <PageErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </PageErrorBoundary>
          </Suspense>
        </div>
      </SidebarInset>
      {can(me, "patient.edit") ? (
        <PatientFormDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          patientId={null}
        />
      ) : null}
    </SidebarProvider>
  );
}
