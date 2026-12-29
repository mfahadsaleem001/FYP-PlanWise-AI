import "./BrandMark.css";

export default function BrandMark({className=""}) {
  return <img className={"pw-brand-mark "+className} src="/planwise.svg" width="40" height="40" alt="" aria-hidden="true" />;
}
