"use client";
import { useSyncExternalStore, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Container,
  Flex,
  Heading,
  Text,
  TextField,
  RadioCards,
  Card,
  Grid,
  Separator,
  Spinner,
} from "@radix-ui/themes";
import {
  UserIcon,
  TruckIcon,
  CreditCardIcon,
  ShoppingBagIcon,
  ArrowUturnLeftIcon,
} from "@heroicons/react/24/outline";
import { Link, getPathname } from "@/i18n/routing";
import BottomBar from "@/components/bottomBar";
import type { Bag } from "@/shop/bag";
import type { Rates } from "@/shop/delivery";
import { methods, totals, checkoutSchema } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { labels } from "@/shop/labels";
import { money } from "@/shop/pricing";
import { submit } from "./actions";
import { LineSummary } from "@/shop/summary";

export type CheckoutProps = {
  bag: Bag;

  locale: Locales;
  signedIn: boolean;
  canSignIn: boolean;
  saved: Record<string, string | undefined>;
  transfer: boolean;
  rates: Rates;
  percent: number;
};
const inputs = {
  name: "name",
  email: "email",
  phone: "tel",
  street: "address-line1",
  additional: "address-line2",
  city: "address-level2",
  zip: "postal-code",
  country: "country-name",
} as const;
const subscribe = () => () => {};
export default function Checkout(props: CheckoutProps) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!hydrated)
    return <Spinner mt="6" aria-label={labels[props.locale].checkout} />;
  return <CheckoutForm {...props} />;
}
function CheckoutForm({
  bag,
  locale,
  saved,
  rates,
  transfer,
  signedIn,
  canSignIn,
  percent,
}: CheckoutProps) {
  const router = useRouter();
  const path = getPathname({ locale, href: "/order" });
  // Only restore an explicitly saved guest draft when one of its lines is still here.
  const [{ draftKey, draft }] = useState(() => {
    const key = "checkout-" + bag[0].id;
    try {
      const draftKey =
        bag
          .map((l) => "checkout-" + l.id)
          .find((k) => sessionStorage.getItem(k)) ?? key;
      return {
        draftKey,
        draft: JSON.parse(sessionStorage.getItem(draftKey) ?? "{}"),
      };
    } catch {
      return { draftKey: key, draft: {} };
    }
  });
  const t = labels[locale];
  const choices = methods.filter(
    (m) => rates[m] && (transfer || rates[m]?.cod != null),
  );
  const [delivery, setDelivery] = useState<(typeof methods)[number]>(
    choices.includes(draft.delivery)
      ? draft.delivery
      : saved.street && choices.includes("courier")
        ? "courier"
        : choices[0],
  );
  const [payment, setPayment] = useState(
    transfer && !(draft.payment === "cod" && rates[delivery]?.cod != null)
      ? "transfer"
      : "cod",
  );
  const [data, setData] = useState<Record<string, string | undefined>>({
    ...saved,
    country: saved.country || "SK",
    ...Object.fromEntries(
      Object.entries<string>(draft.data ?? {}).filter(([, v]) => !!v),
    ),
  });
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const [review, setReview] = useState(!!draft.review && !!draft.data);
  const [editing, setEditing] = useState(!signedIn);
  const hasContact = !!(saved.email || saved.name || saved.phone);
  const hasAddress = !!(
    saved.street &&
    saved.city &&
    saved.zip &&
    saved.country
  );

  const rate = rates[delivery];
  const currency = (n: number) => money(n, locale);
  const usePercent =
    data.email?.toLowerCase() === saved.email?.toLowerCase() ? percent : 0;
  const { discount, total, subtotal } = totals(
    bag.map((r) => r.quote!),
    rate?.shipping ?? 0,
    payment === "cod" ? (rate?.cod ?? 0) : 0,
    usePercent,
  );
  if (!rate)
    return (
      <Flex direction="column" gap="4" mt="6">
        <Text role="alert" color="red">
          {t.noDelivery}
        </Text>
        <Button asChild>
          <Link href="/order">{t.back}</Link>
        </Button>
      </Flex>
    );
  const courier = delivery === "courier";
  const details = {
    name: data.name,
    email: data.email,
    phone: data.phone,
    delivery,
    payment,
    ...(courier
      ? {
          address: {
            street: data.street,
            additional: data.additional || "",
            city: data.city,
            zip: data.zip,
            country: data.country,
          },
        }
      : { destination: data.destination }),
  };
  function field(key: keyof typeof inputs) {
    return (
      <Flex key={key} asChild direction="column" gap="2">
        <label>
          <Text size="2" weight="medium">
            {key === "email" ? "E-mail" : key === "street" ? t.address : t[key]}
          </Text>
          <TextField.Root
            size="3"
            type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
            required={key !== "additional"}
            autoComplete={inputs[key]}
            name={key}
            value={data[key] ?? ""}
            onChange={(e) => setData({ ...data, [key]: e.target.value })}
          />
        </label>
      </Flex>
    );
  }
  const address = courier
    ? [data.street, data.additional, data.city, data.zip, data.country]
        .filter(Boolean)
        .join(", ")
    : data.destination;
  const editContact = (
    <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
      {t.edit}
    </Button>
  );
  const contact = (
    <Text className="break-words min-w-0">
      {data.name}
      <br />
      {[data.email, data.phone].filter(Boolean).join(" · ")}
    </Text>
  );
  return (
    <Container className="w-full" mt="6" mb="4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(false);
          if (!checkoutSchema.safeParse(details).success) {
            setEditing(true);
            setReview(false);
            setError(true);
            return;
          }
          if (!review) {
            setReview(true);
            window.scrollTo(0, 0);
            return;
          }
          start(async () => {
            try {
              const result = await submit(
                details,
                bag.map(({ id, revision, quote }) => ({
                  id,
                  revision,
                  quote: quote && { price: quote.price },
                })),
                total,
              );
              if (result) {
                try {
                  sessionStorage.removeItem(draftKey);
                } catch {}
                router.replace("/" + locale + "/receipt/" + result.id);
                return;
              }
            } catch {}
            setError(true);
          });
        }}
      >
        <Flex align="center" justify="between" wrap="wrap" gap="3" mb="6">
          <Heading size={{ initial: "7", sm: "8" }}>
            {review ? t.review : t.checkout}
          </Heading>
          {!signedIn && canSignIn && (
            <Button variant="ghost" asChild>
              <Link
                href={{
                  pathname: "/auth",
                  query: { redirect: path + "?step=checkout" },
                }}
                onClick={() => {
                  try {
                    sessionStorage.setItem(
                      draftKey,
                      JSON.stringify({ data, delivery, payment, review }),
                    );
                  } catch {}
                }}
              >
                {t.save}
              </Link>
            </Button>
          )}
        </Flex>
        <Grid
          columns={{ initial: "1", md: "minmax(0, 3fr) minmax(0, 2fr)" }}
          gap={{ initial: "6", md: "8" }}
          align="start"
        >
          <Flex direction="column" gap="6">
            <Flex direction="column" gap="4">
              <Heading as="h2" size="5" className="flex items-center gap-2">
                <UserIcon className="size-6" />
                {t.contact}
              </Heading>
              {review ? (
                contact
              ) : (
                <>
                  {!editing && hasContact && (
                    <Flex align="center" justify="between" gap="4">
                      {contact}
                      {editContact}
                    </Flex>
                  )}
                  <Grid columns={{ initial: "1", xs: "2" }} gap="4">
                    {(editing || !saved.name) && (
                      <div className="col-span-full">{field("name")}</div>
                    )}
                    {(editing || !saved.email) && field("email")}
                    {(editing || !saved.phone) && field("phone")}
                  </Grid>
                </>
              )}
            </Flex>
            <Flex direction="column" gap="4">
              <Heading as="h2" size="5" className="flex items-center gap-2">
                <TruckIcon className="size-6" />
                {t.delivery}
              </Heading>
              {review ? (
                <Text className="break-words">
                  {t[delivery]} · {address}
                </Text>
              ) : (
                <>
                  <RadioCards.Root
                    columns={{ initial: "1", xs: "2" }}
                    aria-label={t.delivery}
                    name="delivery"
                    value={delivery}
                    onValueChange={(value) => {
                      const method = choices.find((m) => m === value);
                      if (!method) return;
                      setDelivery(method);
                      if (rates[method]?.cod === null) setPayment("transfer");
                    }}
                  >
                    {choices.map((method) => (
                      <RadioCards.Item key={method} value={method}>
                        <Flex direction="column" gap="1" width="100%">
                          <Text weight="bold">{t[method]}</Text>
                          <Text color="gray" size="2">
                            {currency(rates[method]!.shipping)}
                          </Text>
                        </Flex>
                      </RadioCards.Item>
                    ))}
                  </RadioCards.Root>
                  {courier && !editing && hasAddress ? (
                    <Flex align="center" justify="between" gap="4">
                      <Text className="break-words min-w-0">{address}</Text>
                      {editContact}
                    </Flex>
                  ) : courier ? (
                    <Grid columns={{ initial: "1", xs: "2" }} gap="4">
                      {field("street")}
                      {field("additional")}
                      {field("city")}
                      {field("zip")}
                      {field("country")}
                    </Grid>
                  ) : (
                    <Flex asChild direction="column" gap="2">
                      <label>
                        <Text weight="medium" size="2">
                          {t.destination}
                        </Text>
                        <TextField.Root
                          size="3"
                          required
                          name="destination"
                          value={data.destination ?? ""}
                          onChange={(e) =>
                            setData({ ...data, destination: e.target.value })
                          }
                        />
                      </label>
                    </Flex>
                  )}
                </>
              )}
            </Flex>
            <Flex direction="column" gap="4">
              <Heading as="h2" size="5" className="flex items-center gap-2">
                <CreditCardIcon className="size-6" />
                {t.payment}
              </Heading>
              {review ? (
                <Text>{payment === "cod" ? t.cod : t.transfer}</Text>
              ) : (
                <RadioCards.Root
                  name="payment"
                  aria-label={t.payment}
                  columns={{ initial: "1", xs: "2" }}
                  value={payment}
                  onValueChange={setPayment}
                >
                  {transfer && (
                    <RadioCards.Item value="transfer">
                      <Text weight="bold" className="w-full">
                        {t.transfer}
                      </Text>
                    </RadioCards.Item>
                  )}
                  {rate.cod !== null && (
                    <RadioCards.Item value="cod">
                      <Flex direction="column" gap="1" width="100%">
                        <Text weight="bold">{t.cod}</Text>
                        <Text color="gray" size="2">
                          {currency(rate.cod)}
                        </Text>
                      </Flex>
                    </RadioCards.Item>
                  )}
                </RadioCards.Root>
              )}
            </Flex>
            {review && (
              <Button
                className="self-start"
                type="button"
                variant="soft"
                onClick={() => {
                  setReview(false);
                  setEditing(true);
                }}
              >
                {t.edit}
              </Button>
            )}
          </Flex>
          <Card asChild size={{ initial: "2", xs: "3" }}>
            <aside>
              <Flex direction="column" gap="4">
                <Flex align="center" justify="between" gap="3" wrap="wrap">
                  <Heading as="h2" size="5" className="flex items-center gap-2">
                    <ShoppingBagIcon className="size-6" />
                    {t.complete}
                  </Heading>
                  <Button asChild variant="ghost" color="gray">
                    <Link href="/order">
                      <ArrowUturnLeftIcon className="size-4" />
                      {t.back}
                    </Link>
                  </Button>
                </Flex>
                {bag.map((row) => (
                  <LineSummary
                    key={row.id}
                    line={row.quote!}
                    locale={locale}
                    source={"line=" + row.id}
                  />
                ))}
                <Flex direction="column" gap="2">
                  <Flex justify="between">
                    <Text>{t.subtotal}</Text>
                    <Text weight="medium">{currency(subtotal)}</Text>
                  </Flex>
                  {discount > 0 && (
                    <Flex justify="between">
                      <Text>
                        {t.discount} · {usePercent}%
                      </Text>
                      <Text weight="medium">−{currency(discount)}</Text>
                    </Flex>
                  )}
                  <Flex justify="between">
                    <Text>{t[delivery]}</Text>
                    <Text weight="medium">{currency(rate.shipping)}</Text>
                  </Flex>
                  {payment === "cod" && (
                    <Flex justify="between">
                      <Text>{t.cod}</Text>
                      <Text weight="medium">{currency(rate.cod ?? 0)}</Text>
                    </Flex>
                  )}
                  <Separator my="1" size="4" />
                  <Flex justify="between">
                    <Text weight="bold">{t.amount}</Text>
                    <Text weight="bold">{currency(total)}</Text>
                  </Flex>
                </Flex>
              </Flex>
            </aside>
          </Card>
        </Grid>
        {error && (
          <Text as="p" mt="4" color="red" role="alert">
            {review ? t.error : t.notReady}
          </Text>
        )}
        <BottomBar gap="3" wrap="wrap" className="z-[5]">
          <Flex direction="column">
            <Text weight="medium">{t.amount}</Text>
            <Text size="4" weight="bold">
              {currency(total)}
            </Text>
          </Flex>
          <Button size="3" loading={pending} type="submit">
            {review ? t.confirm : t.review}
          </Button>
        </BottomBar>
      </form>
    </Container>
  );
}
