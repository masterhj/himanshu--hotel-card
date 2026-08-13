import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { ApiError, apiFetch, baseUrl } from '../api/client';
import type { TableResolution } from '../api/types';
import { colors, spacing } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Scan'>;

const TOKEN_PATTERN = /([0-9A-Za-z]{22})/;

export function extractToken(scanned: string): string | null {
  const fromUrl = scanned.match(/\/t\/([0-9A-Za-z]{22})/);
  if (fromUrl) return fromUrl[1];

  const bare = scanned.trim().match(TOKEN_PATTERN);
  return bare && bare[1].length === scanned.trim().length ? bare[1] : null;
}

export default function ScanScreen({ navigation }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [manualToken, setManualToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async (token: string) => {
    setBusy(true);
    setError(null);

    try {
      const resolved = await apiFetch<TableResolution>(`/api/tables/${token}`);

      if (!resolved.session) {
        setError(
          `Table ${resolved.table.label} is not open yet. Ask a member of staff to seat you.`,
        );
        return;
      }

      navigation.navigate('Menu', {
        sessionId: resolved.session.id,
        restaurantName: resolved.restaurant.name,
        restaurantSlug: resolved.restaurant.slug,
        tableLabel: resolved.table.label,
      });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That code did not work.');
    } finally {
      setBusy(false);
    }
  };

  const onScanned = ({ data }: { data: string }) => {
    if (busy) return;

    const token = extractToken(data);
    if (!token) {
      setError('That is not a table code.');
      return;
    }

    open(token);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.cameraCard}>
        {permission?.granted ? (
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={onScanned}
          />
        ) : (
          <View style={styles.permission}>
            <Text style={styles.body}>
              Point the camera at the QR code on your table to see the menu and order.
            </Text>
            <Pressable style={styles.button} onPress={requestPermission}>
              <Text style={styles.buttonText}>
                {permission ? 'Allow camera' : 'Checking camera...'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      <Text style={styles.label}>Or type the code under the QR</Text>
      <TextInput
        style={styles.input}
        value={manualToken}
        onChangeText={setManualToken}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="22 characters"
        placeholderTextColor={colors.muted}
      />

      <Pressable
        style={[styles.button, (busy || manualToken.trim().length < 22) && styles.buttonDisabled]}
        disabled={busy || manualToken.trim().length < 22}
        onPress={() => open(manualToken.trim())}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Open menu</Text>}
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.footnote}>Connected to {baseUrl}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.lg, backgroundColor: colors.background },
  cameraCard: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  camera: { flex: 1 },
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  body: { color: colors.text, textAlign: 'center', marginBottom: spacing.lg },
  label: { color: colors.muted, marginBottom: spacing.xs },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
    marginBottom: spacing.md,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    padding: spacing.md,
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '600' },
  error: { color: colors.danger, marginTop: spacing.md },
  footnote: { color: colors.muted, fontSize: 12, marginTop: spacing.lg, textAlign: 'center' },
});
