export type SourceKey = 'filah' | 'trout' | 'journalist';
export type TopicCategory = 'tourism' | 'dual' | 'fishing' | 'ceremonial';
export type StanceType = 'support' | 'oppose' | 'neutral' | 'unrecorded';
export type StoryKey = 'free' | 'q1_filah' | 'q1_trout' | 'q2' | 'q3' | 'q4';

export interface SourceFlags {
  filah: boolean;
  trout: boolean;
  journalist: boolean;
}

export interface MemberInfo {
  id: string;
  nameZh: string;
  shortZh: string;
  role: string;
  roleZh: string;
  camp: 'tourism' | 'fishing' | 'neutral' | 'ceremonial';
  campZh: string;
  summary: string;
}

export interface TopicInfo {
  id: string;
  nameZh: string;
  detailZh: string;
  category: TopicCategory;
  categoryZh: string;
}

export interface OrgInfo {
  id: string;
  nameZh: string;
  sector: 'fishing' | 'tourism' | 'civic';
  sectorZh: string;
}

export interface ItemRecord {
  id: string;
  kind: 'discussion' | 'plan';
  kindZh: string;
  shortTitle: string;
  longTitle: string;
  planType?: string | null;
  topicId: string;
  meetingId: string;
  meetingLabel: string;
  meetingOrder: number;
  status?: string | null;
  placeIds: string[];
  inSources: SourceFlags;
}

export interface ParticipationRecord {
  id: string;
  itemId: string;
  kind: 'discussion' | 'plan';
  kindZh: string;
  itemTitle: string;
  meetingId: string;
  meetingOrder: number;
  topicId: string;
  topicNameZh: string;
  topicCategory: TopicCategory;
  actorId: string;
  rawActorId: string;
  actorType: 'person' | 'organization';
  sentiment: number | null;
  stance: StanceType;
  industries: string[];
  reasonEn: string;
  reasonZh: string;
  inSources: SourceFlags;
}

export interface PlaceInfo {
  id: string;
  label: string;
  isNamedLandmark: boolean;
  zone: string;
  zoneZh: string;
  zoneDetail?: string | null;
  city: string;
  lon: number;
  lat: number;
  inSources: SourceFlags;
}

export interface TripStop {
  placeId: string;
  label: string;
  isNamedLandmark: boolean;
  zone: string;
  zoneZh: string;
  city: string;
  lon: number;
  lat: number;
  time: string;
  inSources: SourceFlags;
}

export interface TripRecord {
  id: string;
  personId: string;
  rawDate: string;
  yearPrefix: string;
  normDate: string;
  monthDay: string;
  start: string;
  end: string;
  inSources: SourceFlags;
  stops: TripStop[];
  zonesVisited: string[];
  namedStops: string[];
}

export interface LeaveOneOutRow {
  topicId: string;
  nameZh: string;
  category: TopicCategory;
  categoryZh: string;
  recordCount: number;
  baselineGap: number;
  afterGap: number;
  deltaGap: number;
  absDelta: number;
  afterTourismNet: number;
  afterFishingNet: number;
  flipsDirection: boolean;
}

export interface MC2Bundle {
  meta: {
    challenge: string;
    titleZh: string;
    subtitleZh: string;
    verificationBenchmark: {
      tanteTitanDiscussions: Record<SourceKey, number>;
    };
    cleaningAudit: {
      coordSwappedPlacesFixed: number;
      untypedPlacesFixed: number;
      untypedOrgsFixed: string[];
      untypedPlansFixed: string[];
      roadmapCoordsRestored: string[];
      personTyposFixed: Array<{ from: string; to: string; context: string }>;
      tripYearSplit: {
        year0040: number;
        year2040: number;
        troutTripsIn0040: number;
        troutTripsTotal: number;
      };
    };
    datasetTotals: Record<SourceKey, { nodes: number; links: number }>;
  };
  members: MemberInfo[];
  topics: TopicInfo[];
  organizations: OrgInfo[];
  items: ItemRecord[];
  participations: ParticipationRecord[];
  places: PlaceInfo[];
  trips: TripRecord[];
  sensitivity: {
    baseline: {
      activeCount: number;
      tourismNet: number;
      fishingNet: number;
      netGap: number;
      tourismAvg: number;
      fishingAvg: number;
      ceremonialCount: number;
      unrecordedCount: number;
      perMember: Record<
        string,
        {
          totalRecords: number;
          tourismNet: number;
          fishingNet: number;
          netDiff: number;
        }
      >;
    };
    leaveOneOut: LeaveOneOutRow[];
  };
  geojson: GeoJSON.FeatureCollection;
}
