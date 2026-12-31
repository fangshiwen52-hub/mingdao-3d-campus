# 明道中学 3D 校园导览：规格书（框架）

版本 0.1.0，资料搜集阶段。标「待定」的部分等真实资料到位后再决定。

## 1. 目标与范围

- **目标**：让新生认路，找到想去的建筑与教室；建筑外观尽量接近真实照片。
- **平台**：网页版 3D，Three.js / React Three Fiber。
- **验收**：使用者可以手动游玩，AI 也可以自动游玩。
- **对象**：臺中市私立明道高級中學。不是明道大學，也不是明德高級中學（`mdhs.tc.edu.tw`）。
- **第一版包含**：待定。建议先做校门、主要道路和 2 栋资料最完整的建筑。
- **不包含**：待定。建议排除不宜公开的内部区域。

## 2. 文件

| 文件 | 用途 |
|---|---|
| `campus.json` | 唯一的校园数据来源，画面、导航、导览文字都从这里读取 |
| `CHECKLIST.md` | 每栋建筑要收集什么 |
| `validate-campus.mjs` | 检查数据格式、引用与路线 |
| `photos/<建筑id>/<建筑id>_<angle>_<两位序号>.jpg` | 参考照片，`angle` 取值见检查表 |

## 3. 数据真实性规则

1. 未知填 `null` 或 `[]`，不可猜测。
2. 虚构示范必须有 `isPlaceholder: true`，文字以「【示例占位】」开头，不可与真实数据写在同一条目里。
3. 每个重要字段在 `fieldStatus` 里记录状态与来源，键名是字段路径，例如 `"floors.aboveGround"`。
4. `renderDefaults` 只在值为 `null` 时供画面使用，不可写回建筑数据。

| 状态 | 意思 |
|---|---|
| `placeholder` | 虚构示范 |
| `unverified` | 有人提供但还没核对，包括 AI 搜集而未打开原网页确认的内容 |
| `estimated` | 由照片、卫星图推算，`note` 写明方法 |
| `verified` | 已打开来源确认，必须有 `sourceIds` |
| `conflict` | 来源互相矛盾，`note` 写明各方说法 |

来源优先顺序：学校官方与现场实测，其次建筑师作品集，再次新闻报道，最后维基百科与社群照片。

`dataStatus` 是整栋的概况，取值相同；取关键字段中最差的状态。

## 4. 坐标与方向

- 单位米。`x` 向东，`y` 向上，`z` 向南，北方是 `-z`。
- 原点建议取正门中心地面点，经纬度待定。
- `headingDeg` 是**正立面朝外**的方向：北 0、东 90、南 180、西 270。
- 建筑模型默认正面朝 `+z`，放入场景时 `rotationY = Math.PI - headingDeg * Math.PI / 180`。
- `widthM` 是正面宽，`depthM` 是前后深度，都不随朝向改变。
- 左、右以**站在建筑外面、面对正立面**的人为准。
- `footprint` 是世界坐标的多边形顶点。非矩形建筑必填，填了就以它为准；矩形建筑可留空。
- `level` 采用台湾习惯：1 是地面层，-1 是 B1，没有 0。

经纬度换算（校园范围内足够精确，φ 是原点纬度）：

```text
每度纬度米数 = 111132.92 - 559.82·cos(2φ) + 1.175·cos(4φ)
每度经度米数 = 111412.84·cos(φ) - 93.5·cos(3φ)
x =  (lon - originLon) × 每度经度米数
z = -(lat - originLat) × 每度纬度米数
```

## 5. `campus.json` 字段

空白条目放在 `_templates`，新增时复制过去。以 `_` 开头的键，程序忽略。

### 5.1 建筑 `buildings[]`

| 字段 | 说明 |
|---|---|
| `id` | 小写英文加连字号，定了就不改 |
| `names` | 正式名称（繁体）、英文、俗称、旧名 |
| `category` | `teaching` `admin` `library` `sports` `dining` `dormitory` `arts` `gate` `other` |
| `geometry` | 中心点、经纬度、地面高程、宽、深、高、朝向、轮廓 |
| `floors` | 地上层数、地下层数、标准层高、首层层高 |
| `appearance.palette` | 各部位颜色。照片取色会受光线影响，未经校色标 `estimated` |
| `appearance.materials` | 部位、材质、描述、贴图文件 |
| `appearance.windows` | 窗型、排列、窗框色、玻璃、遮阳 |
| `appearance.roof` | 形式、颜色、材质、屋顶物件 |
| `appearance.facades` | 四个立面各自的描述、开间数、参考照片 |
| `appearance.signage` | 招牌文字、所在立面、位置、横直式、颜色 |
| `entrances` | 每个入口连到一个导航节点；`isMain` 标主入口 |
| `guide` | 简介、新生提示、搜索关键字、每层的 `spaces` |

常用取值：
- `material`：`tile` `washed-stone` `exposed-concrete` `curtain-wall` `paint` `brick` `metal` `other`
- `windows.type`：`sliding` `ribbon` `curtain-wall` `casement` `louver` `other`
- `roof.type`：`flat` `gable` `hip` `shed` `curved` `other`

### 5.2 照片 `photos[]` 与来源 `sources[]`

- `photos[]` 记录文件、建筑、角度、日期、来源、作者与授权。
- `allowedUse`：`reference-only` 只能对照建模；`texture-ok` 才可裁成贴图放进游戏。网络照片默认是前者。

### 5.3 导航 `navigation`

- **节点**类型：`gate` `entrance` `junction` `stairs` `elevator` `bridge-end` `room` `poi`
- **路径**类型：`main-road` `path` `corridor` `sky-bridge` `stairs` `elevator` `ramp`
- 跨楼层只能用 `stairs`、`elevator`、`ramp`。连廊两端各是一个 `bridge-end` 节点。
- `waypoints` 记录转弯点，寻路光带沿着它画，避免穿墙。
- `lengthM` 留空时按坐标计算；只有实测过才填。
- `stepFree: true` 表示全程无台阶；未确认就填 `null`，无障碍路线不会使用它。

### 5.4 教室编号 `roomCodeRules[]`

每条规则写适用建筑、格式、正则表达式、真实例子与来源。各栋规则不同就分开写。没有核实以前，搜索教室只比对 `guide.floors[].spaces[]` 里已有的编号，不自动推算位置。

### 5.5 自动游玩 `autoplayTests[]`

写明起点、终点、是否只走无台阶路线，以及预期结果：能否到达、必经节点、路线长度上限、到达半径、时间上限。

## 6. 功能规格（待定）

| 功能 | 使用的数据 | 初步想法 |
|---|---|---|
| 搜索目的地 | `names` `searchKeywords` `spaces` | 繁体、简体、俗称都能搜到 |
| 寻路光带 | `navigation` | 最短路径；可切换无障碍 |
| 建筑介绍 | `guide` | 靠近入口时显示 |
| 操作方式 | 无 | 电脑键鼠、手机触控，待定 |
| 性能目标 | 无 | 待定，取决于要支援的手机 |

## 7. AI 自动游玩接口（草案）

游戏在测试模式提供 `window.__campusTest`：

```ts
getState(): { position: [number, number, number]; level: number; routeNodeIds: string[]; arrived: boolean }
startRoute(startNodeId: string, targetNodeId: string, options?: { stepFreeOnly?: boolean }): void
setAutoplay(enabled: boolean): void
```

AI 依序执行 `autoplayTests`，每个必经节点截图一次，用来和参考照片比对。

## 8. 验收标准

**数据**
- [ ] `node validate-campus.mjs` 通过
- [ ] 发布前 `node validate-campus.mjs --release` 通过：没有占位数据、关键字段有来源状态、照片文件存在

**外观**（逐栋，对照同角度照片）
- [ ] 楼层数、开间数、窗户排列一致
- [ ] 轮廓、屋顶形式、主要颜色与材质一致
- [ ] 招牌文字逐字正确
- [ ] 不看名称也能认出是哪一栋（请熟悉校园的人判断）

**导航**
- [ ] 从校门可以走到每栋主入口
- [ ] 所有 `autoplayTests` 在游戏内通过，过程中不穿墙、不卡住

## 9. 建筑进度

| 建筑 | 名称核实 | P0 资料 | P1 资料 | 灰模 | 精细外观 | 导航 |
|---|---|---|---|---|---|---|
| 明教樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 輸智大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明道樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 蠡海大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明仁樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明智樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明誠大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 弘道大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明遠大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明謹大樓 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明倫堂 | 是 | 否 | 否 | 否 | 否 | 否 |
| 明衡大樓 | 是 | 否 | 否 | 否 | 否 | 否 |

## 10. 待决定

1. 坐标原点是否采用正门中心？
2. 第一版做哪几栋？
3. 是否取得学校的拍照与校名、校徽使用同意？
4. 楼层配置以哪个学年度为准，之后由谁更新？
5. 建筑名称采用「輸智大樓」还是「輸智樓」这类写法？两份现行官方文件用字不同，见检查表第 4 节。
