import type { Label, Topic } from "@/shop/feedback-insights";

export const topicNames = (sk: boolean): Record<Topic, string> =>
  sk
    ? {
        print: "Kvalita tlače",
        delivery: "Dodanie",
        packaging: "Balenie",
        service: "Komunikácia",
        price: "Cena",
        website: "Web a objednávanie",
        other: "Iné",
      }
    : {
        print: "Print quality",
        delivery: "Delivery",
        packaging: "Packaging",
        service: "Communication",
        price: "Price",
        website: "Website and ordering",
        other: "Other",
      };
export const moodNames = (sk: boolean): Record<Label["mood"], string> =>
  sk
    ? { praise: "Pochvala", criticism: "Kritika" }
    : { praise: "Praise", criticism: "Criticism" };
