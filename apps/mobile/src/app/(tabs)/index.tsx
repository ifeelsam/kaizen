import { router } from 'expo-router';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';

// TODO(step 9): rings, the "Your day" timeline and today's workout card. For now Today only opens the food log.
export default function Today() {
  return (
    <Screen title="Today" subtitle="Small steps, every week.">
      <Button label="Log food" onPress={() => router.push('/log')} />
    </Screen>
  );
}
