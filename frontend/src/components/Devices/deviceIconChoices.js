import {
  faBatteryThreeQuarters,
  faBolt,
  faBroom,
  faCloud,
  faCloudRain,
  faCloudSun,
  faDoorOpen,
  faDroplet,
  faFan,
  faFire,
  faGear,
  faHouse,
  faKey,
  faLightbulb,
  faLock,
  faMicrochip,
  faMusic,
  faPlug,
  faSatelliteDish,
  faShieldHalved,
  faSnowflake,
  faThermometerHalf,
  faVideo,
  faWandMagicSparkles,
  faWind,
} from '@fortawesome/free-solid-svg-icons';
import { deviceIconOptions } from '../../core/deviceIconOptions';

const icons = {
  auto: faWandMagicSparkles, home: faHouse, light: faLightbulb, plug: faPlug, switch: faBolt,
  thermostat: faThermometerHalf, cooling: faSnowflake, wind: faWind, weather: faCloudSun,
  rain: faCloudRain, cloud: faCloud, sensor: faMicrochip, door: faDoorOpen, lock: faLock,
  water: faDroplet, fire: faFire, battery: faBatteryThreeQuarters, security: faShieldHalved,
  camera: faVideo, fan: faFan, audio: faMusic, antenna: faSatelliteDish, cleaning: faBroom,
  settings: faGear, key: faKey,
};
export const DEVICE_ICON_CHOICES = deviceIconOptions.map(choice => ({ ...choice, icon: icons[choice.key] }));

export const DEVICE_ICON_MAP = DEVICE_ICON_CHOICES.reduce((acc, choice) => {
  if (choice.key !== 'auto') {
    acc[choice.key] = choice.icon;
  }
  return acc;
}, {});
