import * as Linking from 'expo-linking';

/** Deep link to a match by its share code: picklematch://m/<code> on devices, https://<host>/m/<code> on web. */
export function shareUrl(code: string) {
  return Linking.createURL(`/m/${code}`);
}
