import Image from "next/image";
import weatherStation from "./weatherStation.jpg";

export default function WeatherStationIllustration() {
  return (
    <Image
      src={weatherStation}
      alt="Weather station mast"
      className="w-full h-auto rounded-lg object-cover"
      priority
    />
  );
}