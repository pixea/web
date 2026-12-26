import Image from "next/image";

export function ProductTile({
  image,
  name,
  description,
  price,
}: {
  image: string;
  name: string;
  description: string;
  price: string;
}) {
  return (
    <span className="group flex flex-col gap-2">
      <span className="overflow-hidden rounded-5 bg-gray-3">
        <Image
          src={image}
          alt=""
          width={600}
          height={450}
          sizes="(min-width: 768px) 31vw, 100vw"
          className="aspect-[4/3] w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
        />
      </span>
      <strong className="mt-1 text-2xl leading-tight tracking-tight group-hover:underline">
        {name}
      </strong>
      <span className="text-lg text-gray-11">{description}</span>
      <span className="text-lg font-semibold text-blue-11">{price}</span>
    </span>
  );
}
