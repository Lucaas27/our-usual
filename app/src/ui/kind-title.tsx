import { useState } from "react";
import { Alert } from "react-native";
import { changeKind, type Kind, type Place, type Want } from "../places";
import { KindSheet } from "./kind-sheet";
import { PictureTitle } from "./rim";

/** A saved place's name on top of its picture, with its kind, which can be changed right there. */
export function KindTitle({ place }: { place: Place | Want }) {
  const [isOpen, setIsOpen] = useState(false);
  const change = (kind: Kind) => {
    try {
      changeKind(place.id, kind);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "Nothing has changed, so try again.");
    }
  };
  return (
    <>
      <PictureTitle
        title={place.name}
        text={place.address}
        kind={place.kind}
        onKind={() => setIsOpen(true)}
      />
      {isOpen ? (
        <KindSheet kind={place.kind} onKind={change} onClose={() => setIsOpen(false)} />
      ) : null}
    </>
  );
}
