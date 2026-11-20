import example from './demo-ojek.json';

export interface DriverListing {
  id: string;
  name: string;
  description: string;
  hours: string;
  phone: string;
  active: boolean;
  demo?: boolean;
}

export const exampleDriver: DriverListing = example;

export function driverMessage(name: string) {
  return `Halo ${name}, saya ingin memesan ojek dari PALUGADA. Titik jemput saya di [lokasi], tujuan ke [tujuan]. Apakah tersedia dan berapa tarifnya?`;
}

export function driverChatLink(driver: DriverListing) {
  const phone = driver.phone.replace(/[\s+()-]/g,'').replace(/^08/,'628');
  return !driver.active || driver.demo || !/^62[0-9]{8,13}$/.test(phone)
    ? null
    : `https://wa.me/${phone}?text=${encodeURIComponent(driverMessage(driver.name))}`;
}
