import {useLayoutEffect, useRef} from "react"
import type {Group} from "three"
import {placeStudioBody} from "./mannequin/studioPlacement"
import type { CharacterRigState } from "../schema/directorProject";
import { ProceduralMannequin } from "./mannequin/ProceduralMannequin";
import type { CharacterBodyType } from "./mannequin/bodyTypes";

interface PrimitiveMannequinProps {
  onLabelAnchorYChange?: (height:number)=>void;
  bodyType?: CharacterBodyType;
  color?: string;
  rigState?: CharacterRigState;
}

export function PrimitiveMannequin({ bodyType, color = "#4F8EF7", onLabelAnchorYChange,rigState }: PrimitiveMannequinProps) {
  const root=useRef<Group>(null)
  useLayoutEffect(()=>{
    if(!root.current?.isGroup)return
    const height=placeStudioBody(root.current,bodyType)
    onLabelAnchorYChange?.(height)
  },[bodyType,rigState,onLabelAnchorYChange])
  return <group ref={root}><ProceduralMannequin bodyType={bodyType} color={color} rigState={rigState} /></group>;
}
