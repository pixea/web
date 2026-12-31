import { getShop } from "@/db/shop";
import HomeScreen from "./screen";

export default async function Page() {
  return <HomeScreen details={await getShop()} />;
}
