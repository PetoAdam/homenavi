import { Redirect } from 'expo-router';

// Keeps the web /groups route usable as a mobile deep link.
export default function GroupsRedirect() {
  return <Redirect href={{ pathname: '/devices', params: { collection: 'groups' } }} />;
}
