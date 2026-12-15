import {Coffee, Laugh, Sunrise, Zap, Orbit, Heart, Compass, Leaf, Droplets, Ghost,
  Smile, CloudRain, Wind, Meh, Moon, PartyPopper, HeartHandshake, MoonStar, Telescope, History, Check} from "lucide-react";

const icons={comfort:Coffee,laughter:Laugh,inspiration:Sunrise,excitement:Zap,mind_bending:Orbit,
  romance:Heart,escapism:Compass,relaxation:Leaf,emotional:Droplets,fear:Ghost,
  happy:Smile,sad:CloudRain,stressed:Wind,bored:Meh,lonely:Moon,excited:PartyPopper,
  romantic:HeartHandshake,tired:MoonStar,curious:Telescope,nostalgic:History};

export function MoodIcon({name,size=20}) {
  const Icon=icons[name];
  return Icon?<Icon size={size} aria-hidden/>:null;
}

export function MoodButton({name,children,selected,...props}) {
  return <button className="chip mood" data-mood={name} aria-pressed={selected} {...props}>
    <MoodIcon name={name}/>{children}<Check className="check" size={15} aria-hidden/>
  </button>;
}
