#!/usr/bin/env python3
"""
VAST 2025 MC2 三源知识图谱清洗、多源对齐与稳健性预计算脚本
读取官方数据包 `补充资料/题8/VAST2025_MC2.zip`，完成：
1. 无类型节点补全与人物拼写错误修正（如 'Sean' -> 'Seal'，补全 19 个缺失 type 的地点、机构与计划节点，并从 road_map 补齐缺失坐标）；
2. 地点经纬度字段颠倒校准（原始 place 节点将经度 -165.x 存入 lat、纬度 39.x 存入 lon，与 oceanus_map.geojson 对齐修正）；
3. 出行日期跨纪年格式标准化（保留 '0040' 与 '2040' 原始批次标记，同时对齐至统一月日时间轴）；
4. 渔业方（FILAH）、旅游方（TROUT）与调查记者（journalist）三份图谱按唯一记录编号独立对齐，杜绝叠加重复计数；
5. 发言立场四分类（支持 / 反对 / 中立 / 未记录态度）与逐一剔除单一议题前后的倾向变化预计算；
6. 按渔业、旅游、记者三份资料分别导出数据文件和委员态度统计表（`数据处理/output/`），字段见 `数据处理/字段格式约定.md`。
"""

from __future__ import annotations
import csv
import json
import os
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ZIP_PATH = BASE_DIR / "补充资料" / "题8" / "VAST2025_MC2.zip"
OUT_JSON = BASE_DIR / "web" / "src" / "data" / "mc2_bundle.json"
EXPORT_DIR = BASE_DIR / "数据处理" / "output"
SPEC_VERSION = "字段格式约定 v1.2"

SOURCE_ZH = {
    "filah": "渔业协会（FILAH）",
    "trout": "旅游协会（TROUT）",
    "journalist": "调查记者（journalist）",
}
STANCE_ORDER = ["support", "oppose", "neutral", "unrecorded"]
STANCE_ZH = {"support": "支持", "oppose": "反对", "neutral": "中立", "unrecorded": "未记录"}
CALIBER_ZH = {"A": "A 只算讨论", "B": "B 讨论加计划"}

MEMBER_META = {
    "Seal": {
        "nameZh": "Seal（主席）",
        "shortZh": "Seal",
        "role": "Committee Chair",
        "roleZh": "委员会主席",
        "camp": "neutral",
        "campZh": "温和中立 / 怕麻烦",
        "summary": "几乎在所有议题上都保持 0 ~ +0.2 的微弱附和，口头禅是“虽然头疼但别人愿干就行”，在渔业与旅游两份残缺卷宗中记录完全一致（均为 7 场讨论、5 项计划）。",
    },
    "Ed Helpsford": {
        "nameZh": "Ed Helpsford（副主席）",
        "shortZh": "Ed Helpsford",
        "role": "Vice Chair",
        "roleZh": "委员会副主席",
        "camp": "fishing",
        "campZh": "偏重基层渔民与民生",
        "summary": "力挺渔工保障房与小型渔船卸货吊机（评分 +1.0，坦言侄子正愁租不到房），对低冲突文旅活动（集市、音乐会）也持开放支持；但在渔业方卷宗中被整个人抹去（0 条）。",
    },
    "Teddy Goldstein": {
        "nameZh": "Teddy Goldstein（财务）",
        "shortZh": "Teddy Goldstein",
        "role": "Treasurer",
        "roleZh": "财务主管",
        "camp": "fishing",
        "campZh": "鲜明亲渔业 / 反旅游扩建",
        "summary": "大小渔船基建项目的坚定支持者（+0.5 ~ +1.0），对扩建旅游码头与海洋观景台明确投反对票（-0.5）；渔业方将他完全隐去（0 条），旅游方则拿他当“委员会偏袒渔业”的头号靶子。",
    },
    "Simone Kat": {
        "nameZh": "Simone Kat（委员）",
        "shortZh": "Simone Kat",
        "role": "Member",
        "roleZh": "委员会委员",
        "camp": "tourism",
        "campZh": "鲜明亲旅游 / 反大渔船与保障房",
        "summary": "旅游业最激进的代言人（24 条旅游表态全数高分支持，均值 +0.88），因担心抢占旅游短租房源而强烈反对渔工保障房（-1.0）及大型起重机（-0.5）；旅游方把她的 45 条会议表态删得一干二净。",
    },
    "Carol Limpet": {
        "nameZh": "Carol Limpet（委员）",
        "shortZh": "Carol Limpet",
        "role": "Member",
        "roleZh": "委员会委员",
        "camp": "tourism",
        "campZh": "亲旅游与社区文化",
        "summary": "积极支持海洋观景台、海滨集市与海鲜节等文旅项目（均值 +0.70），无任何反对票；公务出行次数排全员第一（69 趟），旅游方同样将她的 21 条会议表态全部隐瞒。",
    },
    "Tante Titan": {
        "nameZh": "Tante Titan（委员）",
        "shortZh": "Tante Titan",
        "role": "Member",
        "roleZh": "委员会委员",
        "camp": "ceremonial",
        "campZh": "热衷立碑改名 / 附和文旅",
        "summary": "全案最大盲区：在渔业方与旅游方卷宗中会议参与均为 0 条，但在记者完整卷宗中高达 54 条（28 场讨论 + 26 项计划，全员第一）——其中 63%（34 条）全花在立雕像、公园港区改名等仪式性虚务上，其余 20 条温和支持文旅活动。",
    },
}

MEMBER_ORDER = [
    "Tante Titan",
    "Simone Kat",
    "Carol Limpet",
    "Teddy Goldstein",
    "Ed Helpsford",
    "Seal",
]

TOPIC_META = {
    "expanding_tourist_wharf": {
        "nameZh": "扩建旅游码头设施",
        "detailZh": "扩建 Haacklee 旅游码头及配套接待设施",
        "category": "tourism",
        "categoryZh": "旅游与文旅基建",
    },
    "marine_life_deck": {
        "nameZh": "建设海洋生态观景台",
        "detailZh": "在 Centralia 修建海洋生物观景平台",
        "category": "tourism",
        "categoryZh": "旅游与文旅基建",
    },
    "heritage_walking_tour": {
        "nameZh": "开发历史文化徒步游",
        "detailZh": "在 Haacklee 规划地方历史文化徒步路线",
        "category": "tourism",
        "categoryZh": "旅游与文旅基建",
    },
    "waterfront_market": {
        "nameZh": "新建海滨特色集市",
        "detailZh": "在 Haacklee 设立海滨商业与游客集市",
        "category": "tourism",
        "categoryZh": "旅游与文旅基建",
    },
    "concert": {
        "nameZh": "筹办社区露天音乐会",
        "detailZh": "策划吸引游客与居民参与的音乐演出活动",
        "category": "tourism",
        "categoryZh": "旅游与文旅基建",
    },
    "seafood_festival": {
        "nameZh": "举办年度海鲜文化节",
        "detailZh": "在 Paackland 举办海鲜节（兼顾旅游餐饮与小型渔船销路）",
        "category": "dual",
        "categoryZh": "渔旅双赢活动",
    },
    "affordable_housing": {
        "nameZh": "建设渔业工人保障房",
        "detailZh": "为渔业蓝领提供平价住房（与旅游短租民宿争夺房源）",
        "category": "fishing",
        "categoryZh": "渔业与船只基建",
    },
    "new_crane_lomark": {
        "nameZh": "购置大型港口起重机",
        "detailZh": "拨款为 Lomark 港添置服务大型渔货船的起重机",
        "category": "fishing",
        "categoryZh": "渔业与船只基建",
    },
    "fish_vacuum": {
        "nameZh": "引进吸鱼卸货设备",
        "detailZh": "采购新型渔获吸泵以提升大小渔船卸货效率",
        "category": "fishing",
        "categoryZh": "渔业与船只基建",
    },
    "low_volume_crane": {
        "nameZh": "增设小型渔船卸货吊机",
        "detailZh": "在 Haacklee 增设小吨位吊机（服务个体小渔船，亦具海港观光感）",
        "category": "fishing",
        "categoryZh": "渔业与船只基建",
    },
    "deep_fishing_dock": {
        "nameZh": "商业渔港深水维护",
        "detailZh": "对 Himark 商业渔港开展深水疏浚维护（9 条记录均未登记态度）",
        "category": "fishing",
        "categoryZh": "渔业与船只基建",
    },
    "renaming_park_himark": {
        "nameZh": "更改城市公园名称",
        "detailZh": "对 Himark 市内一处公园重新命名",
        "category": "ceremonial",
        "categoryZh": "立碑改名仪式事务",
    },
    "name_harbor_area": {
        "nameZh": "为风景港区正式命名",
        "detailZh": "为 Port Grove 风景海港区拟定官方名称",
        "category": "ceremonial",
        "categoryZh": "立碑改名仪式事务",
    },
    "statue_john_smoth": {
        "nameZh": "竖立历史人物纪念雕像",
        "detailZh": "在 Port Grove 竖立纪念 John Smoth 的雕像",
        "category": "ceremonial",
        "categoryZh": "立碑改名仪式事务",
    },
    "name_inspection_office": {
        "nameZh": "为港口检查办命名",
        "detailZh": "为 Lomark 港务检查办公室挂牌命名",
        "category": "ceremonial",
        "categoryZh": "立碑改名仪式事务",
    },
}

ORG_META = {
    "Industrial Shipping": {"nameZh": "工业航运集团", "sector": "fishing", "sectorZh": "航运与大型船只"},
    "High Seas Fishing Inc.": {"nameZh": "远洋渔业公司", "sector": "fishing", "sectorZh": "商业捕捞"},
    "Bay Harvest Corporation": {"nameZh": "海湾捕捞集团", "sector": "fishing", "sectorZh": "商业捕捞"},
    "Builders Association": {"nameZh": "建筑商协会", "sector": "fishing", "sectorZh": "工程与保障房建设"},
    "Paackland Container Inc.": {"nameZh": "帕克兰集装箱公司", "sector": "fishing", "sectorZh": "港口货运"},
    "Daughters of Port Grove": {"nameZh": "港林市民传统协会", "sector": "tourism", "sectorZh": "地方历史与文旅"},
    "Tours Central Ticketing": {"nameZh": "旅游中央票务公司", "sector": "tourism", "sectorZh": "观光票务"},
    "Saltwater Serenades": {"nameZh": "海风乐团演艺公司", "sector": "tourism", "sectorZh": "文旅演出"},
    "Harbor Odyssey Tours": {"nameZh": "海港奥德赛游船公司", "sector": "tourism", "sectorZh": "海上观光"},
    "PTA": {"nameZh": "家校联合会（PTA）", "sector": "civic", "sectorZh": "社区教育公益"},
}

REASON_ZH = {
    "Appreciates historical recognition but sees limited practical benefit.": "认可历史纪念意义，但觉得实际作用有限。",
    "Balanced view on new technology applications.": "对引入新技术设备持中立平衡态度。",
    "Believes concerts can bring community together but cautious about potential disruptions.": "认为音乐会能凝聚社区人气，但对噪音与秩序干扰保持谨慎。",
    "Believes it will enhance the cultural appeal and attract more visitors.": "认为这能提升当地文化吸引力，带来更多游客。",
    "Believes it will highlight local history and attract tourists, without being high in cost.": "认为既能彰显本土历史又能吸引游客，且经费开销不高。",
    "Beneficial for small time fishers, who he feels are often overlooked": "有利于个体小渔民——他觉得这群人平时总被委员会忽视。",
    "Cautious but open to evaluating the benefits.": "态度谨慎，但愿意评估项目带来的实际收益。",
    "Conflicts with tourism-focused short-term rentals": "与面向游客的短租民宿利益发生直接冲突。",
    "Conflicts with tourism-focused short-term rentals.": "与面向游客的短租民宿利益发生直接冲突。",
    "Essential for improving efficiency in fishing operations.": "对提升商业渔业装卸作业效率至关重要。",
    "Feels committee should be doing more for blue-collar workers. Nephew is having trouble finding housing": "认为委员会应该多替蓝领工人办实事（他自己的侄子现在就正发愁租不到房）。",
    "Historical recognition aligns with tourism interests.": "历史纪念项目契合当地旅游业宣传利益。",
    "Loves ceremonial gestures and believes they can have a positive impact.": "热衷仪式性命名与立碑活动，坚信这类举动能带来正面社会氛围。",
    "More tourism so more tickets sold.": "游客越多，观光门票就能卖得越多。",
    "Prefers resources to be allocated toward the fishing industry.": "主张把有限的公共资金优先投向渔业基础设施。",
    "Primarily benefits fishing operations, not tourism.": "主要让渔业作业受益，对旅游业没什么帮助。",
    "Primarily benefits large vessel operations, which are essential for the organization.": "主要利好大型作业船只，而这正是该机构的核心业务命脉。",
    "Primarily benefits large vessel operations, with limited relevance to tourism": "主要服务于大型渔货船作业，与旅游业关系不大。",
    "Recognizes the crane's benefit to small-scale operations.": "认可小型吊机对小规模渔船作业的便利作用。",
    "Seems like headache, but if other people are willing to do the work.": "觉得这事挺让人头疼，但如果别人愿意去张罗也行。",
    "Seen as prioritizing tourism over fishing-related infrastructure.": "认为这是在把旅游业凌驾于急需维护的渔业基础设施之上。",
    "Sees educational value but concerned about sustainable funding.": "认可其科普教育价值，但担心后续运营资金能否持续。",
    "Sees great potential in drawing tourists and celebrating local cuisine.": "看好其吸引外地游客、打响本土海鲜美食招牌的潜力。",
    "Small vessels are the backbone of the company, and this improves operations.": "小型渔船是公司的业务支柱，这项设施能直接改善日常运转。",
    "Strongly supports affordable housing for workers.": "强烈支持为基层工人兴建平价保障房。",
    "Strongly supports as it aligns with community and economic interests.": "强烈支持，认为兼顾了社区民生与地方经济增长。",
    "Strongly supports as it could be a major attraction, benefiting tourism.": "强烈支持，认为能成为核心景点并直接拉动旅游业。",
    "Strongly supports as it could benefit small vessel": "强烈支持，认为能给小型渔船带来实惠销路。",
    "Supportive but also feels it is a distraction": "虽不反对，但也觉得搞改名会分散委员会办正事的精力。",
    "Supports affordable housing for workers, which benefits large vessel operations.": "支持工人保障房建设，有助于稳定大型船队的用工需求。",
    "Supports as it aligns well with tourism and local economic growth.": "支持该项目，契合旅游发展与地方经济增长。",
    "Supports as it boosts local economy and community connection.": "支持该项目，有助于活跃地方经济与社区联结。",
    "Supports as it offers community and economic benefits.": "支持该项目，能同时带来社区与经济效益。",
    "Supports small-scale operations, which align with small vessel activities and tourism. Tourism is increasingly focused on small scale pictureque fishing": "支持小规模作业——既服务小渔船，也契合喜欢观赏“传统渔港风情”的旅游新趋势。",
    "Supports tourism growth": "支持旅游业增长。",
    "Symbolic gesture that could attract tourists and improve community pride.": "具有象征意义，有助于吸引游客并增强社区自豪感。",
    "Symbolic gesture with no direct impact on children or education.": "纯属象征性举动，对儿童与学校教育没有直接影响。",
    "Symbolic gesture with no direct impact on fishing or vessel operations.": "纯属象征性举动，对渔业或船只作业没有实际影响。",
    "Symbolic gesture with no direct impact on tourism or vessel operations.": "纯属象征性举动，对旅游业或船只作业都没有实际影响。",
    "Tourism is a competitor for the same resources.": "旅游业正在跟渔业争抢同一笔公共资源与空间。",
    "Useful for fishing operations but may have environmental concerns.": "对渔业卸货很有用，但可能伴随一定环境隐忧。",
    "Would rather see money go to tourism initiatives": "宁愿把这笔经费投给旅游业相关项目。",
}

ZONE_ZH = {
    "government": "政府与公共行政区",
    "commercial": "商业与集市区",
    "tourism": "旅游景区与餐饮地标",
    "industrial": "工业与渔港作业区",
    "residential": "居民生活区",
    "connector": "轮渡与高速交通枢纽",
    "unknown": "未标注功能区",
}


def parse_meeting_order(mid: str) -> int:
    m = re.search(r"(\d+)", str(mid))
    return int(m.group(1)) if m else 99


def classify_stance(sent):
    if sent is None:
        return "unrecorded"
    if sent > 0:
        return "support"
    if sent < 0:
        return "oppose"
    return "neutral"


def stance_counts(rows):
    """四类态度计数，四类都列出（没有的记 0），另附合计。"""
    c = Counter(p["stance"] for p in rows)
    counts = {s: c.get(s, 0) for s in STANCE_ORDER}
    counts["total"] = len(rows)
    return counts


def caliber_split(rows):
    """口径 A：只算讨论；口径 B：讨论加计划。"""
    return {"A": [p for p in rows if p["kind"] == "discussion"], "B": list(rows)}


def export_per_source(bundle):
    """按渔业、旅游、记者三份资料分别导出数据文件，并输出委员四类态度统计表。

    - 每份文件只保留该资料中出现的记录（对应 inSources 为 true）。
    - 出行的停靠点也按该资料过滤，zonesVisited / namedStops 按剩下的停靠点重算，
      避免渔业卷直接读到记者卷的完整停靠点（见字段格式约定 5.2 节）。
    - 三份资料中同一条记录的取值一致（已核对原始数据），统一沿用清洗后的值。
    """
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    csv_rows = []
    written = []

    for src, src_zh in SOURCE_ZH.items():
        parts = [p for p in bundle["participations"] if p["inSources"][src]]
        member_parts = [p for p in parts if p["actorType"] == "person"]

        trips = []
        for tr in bundle["trips"]:
            if not tr["inSources"][src]:
                continue
            stops = [st for st in tr["stops"] if st["inSources"][src]]
            trip = dict(tr)
            trip["stops"] = stops
            trip["zonesVisited"] = list(dict.fromkeys(st["zone"] for st in stops))
            trip["namedStops"] = [st["label"] for st in stops if st["isNamedLandmark"]]
            trips.append(trip)

        by_member = {}
        for mid in MEMBER_ORDER:
            rows = caliber_split([p for p in member_parts if p["actorId"] == mid])
            by_member[mid] = {k: stance_counts(v) for k, v in rows.items()}
        all_rows = caliber_split(member_parts)
        all_members = {k: stance_counts(v) for k, v in all_rows.items()}

        payload = {
            "meta": {
                "source": src,
                "sourceZh": src_zh,
                "spec": SPEC_VERSION,
                "generatedFrom": "补充资料/题8/VAST2025_MC2.zip",
                "counts": {
                    "participations": len(parts),
                    "memberParticipationsA": all_members["A"]["total"],
                    "memberParticipationsB": all_members["B"]["total"],
                    "memberDistinctItemsA": len({p["itemId"] for p in all_rows["A"]}),
                    "memberDistinctItemsB": len({p["itemId"] for p in all_rows["B"]}),
                    "items": sum(1 for i in bundle["items"] if i["inSources"][src]),
                    "places": sum(1 for p in bundle["places"] if p["inSources"][src]),
                    "trips": len(trips),
                    "tripsWithStops": sum(1 for t in trips if t["stops"]),
                },
            },
            "memberStanceStats": {
                "byMember": by_member,
                "allMembers": all_members,
            },
            "members": bundle["members"],
            "topics": bundle["topics"],
            "organizations": bundle["organizations"],
            "items": [i for i in bundle["items"] if i["inSources"][src]],
            "participations": parts,
            "places": [p for p in bundle["places"] if p["inSources"][src]],
            "trips": trips,
        }
        out_path = EXPORT_DIR / f"{src}.json"
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        written.append((out_path, payload["meta"]["counts"]))

        for cal in ("A", "B"):
            for mid in MEMBER_ORDER:
                csv_rows.append((cal, src, mid, by_member[mid][cal]))
            csv_rows.append((cal, src, "全体委员合计（发言人次）", all_members[cal]))

    csv_path = EXPORT_DIR / "委员态度统计.csv"
    csv_rows.sort(key=lambda r: (r[0], list(SOURCE_ZH).index(r[1])))
    # utf-8-sig：Excel 直接双击打开时中文不乱码
    with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["口径", "资料来源", "委员"] + [STANCE_ZH[s] for s in STANCE_ORDER] + ["合计"])
        for cal, src, who, counts in csv_rows:
            w.writerow([CALIBER_ZH[cal], SOURCE_ZH[src], who] + [counts[s] for s in STANCE_ORDER] + [counts["total"]])
    written.append((csv_path, {"rows": len(csv_rows)}))
    return written


def main():
    with zipfile.ZipFile(ZIP_PATH) as z:
        filah_raw = json.loads(z.read("MC2_release/FILAH.json"))
        trout_raw = json.loads(z.read("MC2_release/TROUT.json"))
        journ_raw = json.loads(z.read("MC2_release/journalist.json"))
        geo_raw = json.loads(z.read("MC2_release/oceanus_map.geojson"))
        roadmap_raw = json.loads(z.read("MC2_release/road_map.json"))

    roadmap_lookup = {n["id"]: n for n in roadmap_raw["nodes"]}

    # Build lookup sets for FILAH and TROUT
    filah_node_ids = {n["id"] for n in filah_raw["nodes"]}
    trout_node_ids = {n["id"] for n in trout_raw["nodes"]}

    def edge_sig(l):
        src = l["source"]
        tgt = "Seal" if l["target"] == "Sean" else l["target"]
        role = (l.get("role") or "NO_ROLE").lower()
        tm = str(l.get("time") or "")
        return (src, tgt, role, tm)

    filah_edges = {edge_sig(l) for l in filah_raw["links"]}
    trout_edges = {edge_sig(l) for l in trout_raw["links"]}

    # Cleaning audit counters
    untyped_places_fixed = []
    untyped_orgs_fixed = []
    untyped_plans_fixed = []
    person_typos_fixed = []
    coord_swapped_count = 0
    roadmap_coord_restored = []

    nodes = {}
    for raw_n in journ_raw["nodes"]:
        n = dict(raw_n)
        nid = n["id"]
        if "type" not in n:
            if "lat" in n and "lon" in n:
                n["type"] = "place"
                untyped_places_fixed.append(str(n.get("label") or nid))
            elif nid in ORG_META:
                n["type"] = "entity.organization"
                untyped_orgs_fixed.append(str(nid))
            elif nid == "Sean":
                person_typos_fixed.append({"from": "Sean", "to": "Seal", "context": "name_harbor_area_Meeting_14_Finalize_Name_Discussion"})
                continue
            elif nid in roadmap_lookup:
                rm = roadmap_lookup[nid]
                n["type"] = "place"
                # roadmap has proper longitude (-165) and latitude (39)
                n["lon_clean"] = rm["longitude"]
                n["lat_clean"] = rm["latitude"]
                n["zone"] = rm.get("zone") or "unknown"
                n["city"] = rm.get("city_name") or ""
                n["label"] = rm.get("name") or str(nid)
                roadmap_coord_restored.append(str(nid))
            elif isinstance(nid, str) and ("_Meeting_" in nid or "_Travel_" in nid):
                n["type"] = "plan"
                n["short_title"] = nid
                n["long_title"] = nid.replace("_", " ")
                n["plan_type"] = "Travel" if "_Travel_" in nid else "Meeting"
                n["label"] = nid
                untyped_plans_fixed.append(nid)
        nodes[nid] = n

    # Normalize place coordinates (raw JSON stored lon in 'lat' and lat in 'lon')
    places = {}
    for nid, n in nodes.items():
        if n.get("type") == "place":
            if "lon_clean" in n:
                lon, lat = n["lon_clean"], n["lat_clean"]
            else:
                raw_lat, raw_lon = n.get("lat"), n.get("lon")
                if isinstance(raw_lat, (int, float)) and raw_lat < -90:
                    lon, lat = raw_lat, raw_lon
                    coord_swapped_count += 1
                else:
                    lon, lat = raw_lon, raw_lat
            rm = roadmap_lookup.get(nid, {})
            label_raw = n.get("label")
            has_named_label = bool(label_raw and str(label_raw) != str(nid))
            places[str(nid)] = {
                "id": str(nid),
                "label": str(label_raw) if has_named_label else (rm.get("name") or f"站点 #{nid}"),
                "isNamedLandmark": has_named_label or bool(rm.get("name")),
                "zone": n.get("zone") or rm.get("zone") or "unknown",
                "zoneZh": ZONE_ZH.get(n.get("zone") or rm.get("zone") or "unknown", "其他区域"),
                "zoneDetail": n.get("zone_detail"),
                "city": rm.get("city_name") or "",
                "lon": round(float(lon), 6),
                "lat": round(float(lat), 6),
                "inSources": {
                    "filah": nid in filah_node_ids,
                    "trout": nid in trout_node_ids,
                    "journalist": True,
                },
            }

    # Map items (discussions & plans) -> topic, meeting, places, status
    topic_ids = list(TOPIC_META.keys())
    item_topic = {}
    item_meeting = {}
    item_places = defaultdict(list)
    item_status = {}
    disc_to_plan = {}

    for l in journ_raw["links"]:
        role = (l.get("role") or "").lower()
        s, t = l["source"], l["target"]
        if role in ("about", "plan") and nodes.get(t, {}).get("type") == "topic":
            item_topic[s] = t
        elif role == "about" and nodes.get(s, {}).get("type") == "discussion" and nodes.get(t, {}).get("type") == "plan":
            disc_to_plan[s] = t
            if l.get("status"):
                item_status[s] = l["status"]
                item_status[t] = l["status"]
        elif role == "part_of" and nodes.get(s, {}).get("type") == "meeting":
            item_meeting[t] = s
        elif role in ("refers_to", "travel") and str(t) in places:
            item_places[s].append(str(t))

    for d_id, p_id in disc_to_plan.items():
        if d_id not in item_topic and p_id in item_topic:
            item_topic[d_id] = item_topic[p_id]
        if p_id not in item_topic and d_id in item_topic:
            item_topic[p_id] = item_topic[d_id]
        if p_id not in item_meeting and d_id in item_meeting:
            item_meeting[p_id] = item_meeting[d_id]

    for nid, n in nodes.items():
        if n.get("type") in ("discussion", "plan") and nid not in item_topic:
            for tid in sorted(topic_ids, key=len, reverse=True):
                if str(nid).startswith(tid):
                    item_topic[nid] = tid
                    break

    # Build items dict
    items = {}
    for nid, n in nodes.items():
        ntype = n.get("type")
        if ntype in ("discussion", "plan"):
            tid = item_topic.get(nid, "unknown")
            mid = item_meeting.get(nid)
            if not mid:
                m_match = re.search(r"Meeting_(\d+)", str(nid))
                if m_match:
                    mid = f"Meeting_{m_match.group(1)}"
            m_order = parse_meeting_order(mid) if mid else 99
            m_node = nodes.get(mid, {}) if mid else {}
            items[str(nid)] = {
                "id": str(nid),
                "kind": ntype,
                "kindZh": "公开讨论" if ntype == "discussion" else "行动计划",
                "shortTitle": n.get("short_title") or str(nid),
                "longTitle": n.get("long_title") or n.get("label") or str(nid),
                "planType": n.get("plan_type"),
                "topicId": tid,
                "meetingId": mid or "未标注会议",
                "meetingLabel": m_node.get("label") or (f"第 {m_order} 次会议" if m_order < 99 else "场外计划"),
                "meetingOrder": m_order,
                "status": item_status.get(nid),
                "placeIds": sorted(set(item_places.get(nid, []))),
                "inSources": {
                    "filah": nid in filah_node_ids,
                    "trout": nid in trout_node_ids,
                    "journalist": True,
                },
            }

    # Build participations list
    participations = []
    for idx, l in enumerate(journ_raw["links"]):
        if (l.get("role") or "").lower() != "participant":
            continue
        src = str(l["source"])
        raw_tgt = str(l["target"])
        tgt = "Seal" if raw_tgt == "Sean" else raw_tgt
        actor_type = "person" if tgt in MEMBER_META else "organization"
        item = items.get(src, {})
        tid = item.get("topicId", "unknown")
        t_meta = TOPIC_META.get(tid, {})
        sent = l.get("sentiment")
        sent_val = float(sent) if isinstance(sent, (int, float)) else None
        sig = edge_sig(l)
        raw_inds = l.get("industry") or []
        reason_en = l.get("reason") or ""
        participations.append({
            "id": f"part_{idx}",
            "itemId": src,
            "kind": item.get("kind", "discussion"),
            "kindZh": item.get("kindZh", "公开讨论"),
            "itemTitle": item.get("longTitle", src),
            "meetingId": item.get("meetingId", ""),
            "meetingOrder": item.get("meetingOrder", 99),
            "topicId": tid,
            "topicNameZh": t_meta.get("nameZh", tid),
            "topicCategory": t_meta.get("category", "unknown"),
            "actorId": tgt,
            "rawActorId": raw_tgt,
            "actorType": actor_type,
            "sentiment": sent_val,
            "stance": classify_stance(sent_val),
            "industries": raw_inds,
            "reasonEn": reason_en,
            "reasonZh": REASON_ZH.get(reason_en, reason_en if not reason_en else f"原文：{reason_en}"),
            "inSources": {
                "filah": sig in filah_edges,
                "trout": sig in trout_edges,
                "journalist": True,
            },
        })

    # Build trips list
    trip_person_map = {}
    trip_stops_map = defaultdict(list)
    for l in journ_raw["links"]:
        if "role" in l:
            continue
        s, t = l["source"], l["target"]
        if nodes.get(s, {}).get("type") != "trip":
            continue
        tgt = "Seal" if t == "Sean" else t
        if tgt in MEMBER_META:
            trip_person_map[s] = tgt
        elif str(t) in places:
            sig = edge_sig(l)
            pl = places[str(t)]
            trip_stops_map[s].append({
                "placeId": str(t),
                "label": pl["label"],
                "isNamedLandmark": pl["isNamedLandmark"],
                "zone": pl["zone"],
                "zoneZh": pl["zoneZh"],
                "city": pl["city"],
                "lon": pl["lon"],
                "lat": pl["lat"],
                "time": str(l.get("time") or ""),
                "inSources": {
                    "filah": sig in filah_edges,
                    "trout": sig in trout_edges,
                    "journalist": True,
                },
            })

    trips = []
    for nid, n in nodes.items():
        if n.get("type") != "trip":
            continue
        raw_date = str(n.get("date") or "")
        year_prefix = raw_date[:4]
        month_day = raw_date[5:] if len(raw_date) >= 10 else raw_date
        norm_date = f"2040-{month_day}"
        person_id = trip_person_map.get(nid, "Unknown")
        stops = sorted(trip_stops_map.get(nid, []), key=lambda x: x["time"])
        zones_visited = list(dict.fromkeys(st["zone"] for st in stops))
        named_stops = [st["label"] for st in stops if st["isNamedLandmark"]]
        trips.append({
            "id": str(nid),
            "personId": person_id,
            "rawDate": raw_date,
            "yearPrefix": year_prefix,
            "normDate": norm_date,
            "monthDay": month_day,
            "start": str(n.get("start") or ""),
            "end": str(n.get("end") or ""),
            "inSources": {
                "filah": nid in filah_node_ids,
                "trout": nid in trout_node_ids,
                "journalist": True,
            },
            "stops": stops,
            "zonesVisited": zones_visited,
            "namedStops": named_stops,
        })
    trips.sort(key=lambda x: (x["normDate"], x["start"], x["id"]))

    # Compute leave-one-topic-out sensitivity table on person participations in journalist dataset
    person_parts = [p for p in participations if p["actorType"] == "person"]

    def compute_bias_metrics(excluded_topics: set[str]):
        active = [p for p in person_parts if p["topicId"] not in excluded_topics]
        # Score by topic category:
        # tourism score: sum of sentiment on tourism + 0.5 * dual (or count & net sentiment separately for pure transparency!)
        # Even cleaner and 100% transparent: track exact net sentiment sum and average for Tourism-linked vs Fishing-linked records!
        # Let's use BOTH:
        # 1) Tagged industry or topic category:
        #    - Tourism domain: topicCategory == 'tourism' or 'tourism' in industries
        #    - Fishing domain: topicCategory == 'fishing' or 'small vessel' in industries or 'large vessel' in industries
        #      (Note: 'seafood_festival' is tagged BOTH 'tourism' and 'small vessel', so if excluded, both drop equally; let's check both tagged-industry sum and pure-category sum!)
        tour_sents = []
        fish_sents = []
        cerem_count = 0
        unrec_count = 0
        per_member = {}
        for m_id in MEMBER_ORDER:
            m_recs = [p for p in active if p["actorId"] == m_id]
            m_tour = [p["sentiment"] for p in m_recs if p["sentiment"] is not None and (p["topicCategory"] == "tourism" or "tourism" in p["industries"])]
            m_fish = [p["sentiment"] for p in m_recs if p["sentiment"] is not None and (p["topicCategory"] == "fishing" or "small vessel" in p["industries"] or "large vessel" in p["industries"])]
            t_sum = round(sum(m_tour), 2)
            f_sum = round(sum(m_fish), 2)
            per_member[m_id] = {
                "totalRecords": len(m_recs),
                "tourismNet": t_sum,
                "fishingNet": f_sum,
                "netDiff": round(t_sum - f_sum, 2),  # >0 leans tourism, <0 leans fishing
            }
        for p in active:
            if p["topicCategory"] == "ceremonial":
                cerem_count += 1
            if p["sentiment"] is None:
                unrec_count += 1
                continue
            is_t = p["topicCategory"] == "tourism" or "tourism" in p["industries"]
            is_f = p["topicCategory"] == "fishing" or "small vessel" in p["industries"] or "large vessel" in p["industries"]
            if is_t:
                tour_sents.append(p["sentiment"])
            if is_f:
                fish_sents.append(p["sentiment"])
        t_net = round(sum(tour_sents), 2)
        f_net = round(sum(fish_sents), 2)
        return {
            "activeCount": len(active),
            "tourismNet": t_net,
            "fishingNet": f_net,
            "netGap": round(t_net - f_net, 2),  # positive = overall more net support for tourism than fishing
            "tourismAvg": round(t_net / len(tour_sents), 3) if tour_sents else 0,
            "fishingAvg": round(f_net / len(fish_sents), 3) if fish_sents else 0,
            "ceremonialCount": cerem_count,
            "unrecordedCount": unrec_count,
            "perMember": per_member,
        }

    baseline = compute_bias_metrics(set())
    leave_one_out = []
    for tid, tmeta in TOPIC_META.items():
        res = compute_bias_metrics({tid})
        t_recs = [p for p in person_parts if p["topicId"] == tid]
        delta_gap = round(res["netGap"] - baseline["netGap"], 2)
        leave_one_out.append({
            "topicId": tid,
            "nameZh": tmeta["nameZh"],
            "category": tmeta["category"],
            "categoryZh": tmeta["categoryZh"],
            "recordCount": len(t_recs),
            "baselineGap": baseline["netGap"],
            "afterGap": res["netGap"],
            "deltaGap": delta_gap,
            "absDelta": round(abs(delta_gap), 2),
            "afterTourismNet": res["tourismNet"],
            "afterFishingNet": res["fishingNet"],
            "flipsDirection": (res["netGap"] * baseline["netGap"]) < 0,
        })
    leave_one_out.sort(key=lambda x: (-x["absDelta"], -x["recordCount"]))

    # Verify Tante Titan discussion deduplication benchmark: 0 / 0 / 28
    tt_disc = {
        src_key: len({
            p["itemId"]
            for p in person_parts
            if p["actorId"] == "Tante Titan" and p["kind"] == "discussion" and p["inSources"][src_key]
        })
        for src_key in ("filah", "trout", "journalist")
    }
    assert tt_disc == {"filah": 0, "trout": 0, "journalist": 28}, f"Unexpected Tante Titan discussion counts: {tt_disc}"

    # Build final bundle
    bundle = {
        "meta": {
            "challenge": "VAST Challenge 2025 · Mini-Challenge 2",
            "titleZh": "谁在裁剪真相？Oceanus 岛发展委员会偏见调查工作台",
            "subtitleZh": "对比渔业协会（FILAH）、旅游业协会（TROUT）与调查记者（Ms. Moray）的三份知识图谱卷宗",
            "verificationBenchmark": {
                "tanteTitanDiscussions": tt_disc,
            },
            "cleaningAudit": {
                "coordSwappedPlacesFixed": coord_swapped_count,
                "untypedPlacesFixed": len(untyped_places_fixed),
                "untypedOrgsFixed": untyped_orgs_fixed,
                "untypedPlansFixed": untyped_plans_fixed,
                "roadmapCoordsRestored": roadmap_coord_restored,
                "personTyposFixed": person_typos_fixed,
                "tripYearSplit": {
                    "year0040": sum(1 for tr in trips if tr["yearPrefix"] == "0040"),
                    "year2040": sum(1 for tr in trips if tr["yearPrefix"] == "2040"),
                    "troutTripsIn0040": sum(1 for tr in trips if tr["inSources"]["trout"] and tr["yearPrefix"] == "0040"),
                    "troutTripsTotal": sum(1 for tr in trips if tr["inSources"]["trout"]),
                },
            },
            "datasetTotals": {
                "filah": {"nodes": len(filah_raw["nodes"]), "links": len(filah_raw["links"])},
                "trout": {"nodes": len(trout_raw["nodes"]), "links": len(trout_raw["links"])},
                "journalist": {"nodes": len(journ_raw["nodes"]), "links": len(journ_raw["links"])},
            },
        },
        "members": [
            {"id": mid, **MEMBER_META[mid]}
            for mid in MEMBER_ORDER
        ],
        "topics": [
            {"id": tid, **TOPIC_META[tid]}
            for tid in TOPIC_META
        ],
        "organizations": [
            {"id": oid, **ORG_META[oid]}
            for oid in ORG_META
        ],
        "items": list(items.values()),
        "participations": participations,
        "places": list(places.values()),
        "trips": trips,
        "sensitivity": {
            "baseline": baseline,
            "leaveOneOut": leave_one_out,
        },
        "geojson": geo_raw,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Successfully generated {OUT_JSON} ({OUT_JSON.stat().st_size / 1024:.1f} KB)")
    print("Cleaning Audit:", json.dumps(bundle["meta"]["cleaningAudit"], ensure_ascii=False, indent=2))
    print("Tante Titan benchmark (discussions):", tt_disc)
    print("Baseline net metrics:", json.dumps({k: v for k, v in baseline.items() if k != "perMember"}, ensure_ascii=False))
    print("Per-member baseline:", json.dumps(baseline["perMember"], ensure_ascii=False, indent=2))
    print("Top 6 Leave-One-Out impacts:")
    for row in leave_one_out[:6]:
        print(" ", row)

    print("Per-source exports:")
    for path, counts in export_per_source(bundle):
        print(f"  {path.relative_to(BASE_DIR)}  {json.dumps(counts, ensure_ascii=False)}")


if __name__ == "__main__":
    main()
