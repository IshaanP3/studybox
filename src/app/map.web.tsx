// Web only, for checking screens in a browser: the iPhone uses map.tsx (react-native-maps has
// no web version). Expo Router ignores this file on iOS.
import { Screen } from '@/components/screen';
import { MessageCard } from '@/components/status-card';

export default function MapScreen() {
  return (
    <Screen title="Map">
      <MessageCard
        icon="mappin.slash"
        title="The map is on the iPhone app"
        message="This browser copy is for checking the other screens."
      />
    </Screen>
  );
}
