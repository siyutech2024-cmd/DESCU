import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { isBarePoint } from './mapLinks';

/** Where they meet, in words: a point without a name is "the point on the map", not two numbers. */
export const PlaceName: React.FC<{ label: string }> = ({ label }) => {
    const c = useCopy();
    return <>{isBarePoint(label) ? c('El punto del mapa', 'The point on the map', '地图上的位置') : label}</>;
};
