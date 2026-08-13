import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CartProvider } from './src/state/CartProvider';
import ScanScreen from './src/screens/ScanScreen';
import MenuScreen from './src/screens/MenuScreen';
import CartScreen from './src/screens/CartScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import { colors } from './src/theme';

export type RootStackParamList = {
  Scan: undefined;
  Menu: { sessionId: number; restaurantName: string; restaurantSlug: string; tableLabel: string };
  Cart: { sessionId: number; restaurantSlug: string };
  Orders: { sessionId: number };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  return (
    <SafeAreaProvider>
      <CartProvider>
        <NavigationContainer>
          <StatusBar style="dark" />
          <Stack.Navigator
            screenOptions={{
              headerStyle: { backgroundColor: colors.surface },
              headerTintColor: colors.text,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="Scan" component={ScanScreen} options={{ title: 'Scan your table' }} />
            <Stack.Screen
              name="Menu"
              component={MenuScreen}
              options={({ route }) => ({ title: route.params.restaurantName })}
            />
            <Stack.Screen name="Cart" component={CartScreen} options={{ title: 'Your cart' }} />
            <Stack.Screen name="Orders" component={OrdersScreen} options={{ title: 'Your orders' }} />
          </Stack.Navigator>
        </NavigationContainer>
      </CartProvider>
    </SafeAreaProvider>
  );
}
