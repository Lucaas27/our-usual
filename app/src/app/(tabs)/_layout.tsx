import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { MainMenu } from "../../ui/main-menu";
import { UnderMenu } from "../../ui/under-menu";

// The tabs call this as a function, and only a component may use hooks.
const menu = (props: BottomTabBarProps) => <MainMenu {...props} />;

/**
 * The pages under the menu, two of them under Discover. Each stays as you left it while you look at
 * another.
 */
export default function TabsLayout() {
  return (
    <UnderMenu value>
      <Tabs screenOptions={{ headerShown: false }} tabBar={menu}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="lists" />
        <Tabs.Screen name="public" />
        <Tabs.Screen name="taste" />
        <Tabs.Screen name="profile" />
      </Tabs>
    </UnderMenu>
  );
}
