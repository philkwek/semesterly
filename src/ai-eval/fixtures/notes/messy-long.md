wk5 mixed notes sry messy

sorting: bubble O(n^2) stable, selection O(n^2) not stable, insertion O(n^2) stable but O(n) if nearly sorted, merge O(n log n) stable needs O(n) space, quick O(n log n) expected not stable in place
quicksort pivot choice matters - random pivot => expected n log n, worst case n^2 if always pick min
invariant for selection sort: after j iterations smallest j items sorted in first j slots
invariant for insertion: first j sorted but not nec smallest!! (always comes out in quiz)

TA said midterm covers up to hashing not graphs

BST: left < node < right. search insert delete all O(h). h can be n if inserted in order
delete w/ 2 children: replace w/ successor, successor has at most 1 child
AVL: |h(left) - h(right)| <= 1 so h < 2 log n. rotate on insert max 2 rotations, delete up to log n rotations
right rotate for left heavy, left-right case = left rotate child first then right rotate
augmented trees: store weight for rank/select. must update on rotation
order stats: select(k) compare k to weight(left)+1

quicksort 3 way partition for duplicates. otherwise all dup => n^2
paranoid quicksort: re-pick pivot until 1/10 9/10 split, expected 2 tries

hashing
h(k) = k mod m , m prime not near power of 2
chaining: expected search O(1 + n/m)
java hashCode must match equals. if override equals must override hashCode
open addressing: linear probing => clusters, load < 1 needed, delete needs tombstone
double hashing h(k,i) = f(k) + i*g(k) mod m, g(k) relatively prime to m
table resize: double when full, halve when 1/4 full (not 1/2 !!) amortised O(1)

merge sort invariant? recursion T(n) = 2T(n/2) + O(n)
stable = equal elements keep order

```java
int hash(int k) {
    return ((k % m) + m) % m; // neg k
}
```

midterm 8 mar 6.30pm MPSH, bring matric card
lab 3 due fri 2359 - implement AVL w/ rank
to ask: why is quickselect O(n) expected? T(n) = T(n/2) + O(n) => 2n i think
kd tree: alternate x and y split each level. from rec 4, prob not tested
interval tree: node stores interval + max endpoint in subtree. search: if x > max(left) go right else left
if go left and not found then not in right either (proof in slides 34)
bst inorder traversal gives sorted. O(n)
trie: O(L) search L = string length, more space than bst of strings
see https://visualgo.net/en/bst for rotations

graphs wk8
adj list O(V+E) space, adj matrix O(V^2). matrix good for dense + fast edge query. list good for enumerate nbrs
BFS queue, shortest path in unweighted. DFS stack. both O(V+E) w/ adj list, O(V^2) matrix
forgot: BFS tree != DFS tree. diameter = longest shortest path
bellman ford: relax all edges V-1 times O(VE), detects neg cycle if Vth pass still changes. can stop early if pass has no change
dijkstra: greedy, PQ, no neg edges, O((V+E) log V) = O(E log V)
why dijkstra fail w neg edge: finished node dist can still go down
DAG: topo order then relax in order O(V+E). longest path = negate edges
topo sort: post order DFS reversed, or Kahn's: repeatedly remove in-degree 0
dijkstra w/ AVL as PQ also ok
bellman ford on graph w same weights => just use BFS

MST wk10
cut property: min edge across any cut is in MST. cycle property: max edge in cycle not in MST
prim: PQ like dijkstra but key = edge weight only. O(E log V)
kruskal: sort edges, union find. O(E log V)
MST not same as shortest path tree!!!
boruvka: each component add min outgoing edge, log V rounds
if all weights same: any spanning tree, BFS/DFS O(E)
weights 1..10 => kruskal w buckets O(alpha E)
max spanning tree: negate weights
union find: quick find O(1) find O(n) union, quick union O(n) both, weighted union O(log n), path compression ~ alpha(n)
rmb weighted union links smaller TREE under bigger

DP wk11
optimal substructure + overlapping subproblems
LIS: S[i] = longest ending at / starting from i. O(n^2), binary search version n log n
prize collecting: P[v,k] max prize in exactly k steps, O(kE)
floyd warshall S[v,w,P_k] = min(S[v,w,P_k-1], S[v,k,P_k-1]+S[k,w,P_k-1]) O(V^3)
vertex cover on tree S[v,0] S[v,1], O(V)
topdown memo vs bottom up same complexity usually, bottom up no recursion overhead
floyd warshall for transitive closure use OR / AND

finals 28 apr 9am. open book?? check canvas
graph modelling qns: think what is node what is edge. duplicate graph trick for states e.g. used coupon or not
neg cycle => shortest path undefined
floyd stores next hop to rebuild path
super source trick for multi source shortest path, or push all sources to queue at start for BFS
[ ] past yr paper 2122 q5
[ ] redo PS7
[x] tut 9

random econs notes got mixed in here
opportunity cost = next best alternative given up, not sum of all
sunk cost ignore. marginal benefit = marginal cost at optimum
demand shifts: income, taste, price of related goods, expectations, no of buyers. price change = movement along NOT shift
supply shifts: input cost, tech, expectations, no of sellers
elasticity = % change Q / % change P. midpoint method. elastic if > 1, then raising price lowers revenue
inelastic e.g. insulin, salt. long run more elastic than short run
tax burden falls on more inelastic side!! doesnt matter who legally pays
DWL bigger when elastic
price ceiling below eqm => shortage, floor above eqm => surplus. min wage is floor
consumer surplus = area below demand above price
GDP = C + I + G + NX. excludes used goods, transfers, intermediate goods
real GDP uses base yr prices. deflator = nominal/real x 100
CPI basket fixed so overstates inflation (substitution bias)
unemployment = U / LF. discouraged workers not counted
frictional structural cyclical. natural rate = frictional + structural
MV = PY quantity theory
fisher: nominal i = real r + inflation
money multiplier 1/RR. if RR 10% deposit 100 => 1000 total
central bank buys bonds => money supply up => i down => I up
SG uses exchange rate not interest rate as policy (S$NEER band)
comparative adv = lower opp cost, not absolute adv. both gain from trade
tariff: domestic producers gain, consumers lose more. DWL 2 triangles
quota same but quota rent goes to licence holders
crowding out: G up => i up => I down
multiplier 1/(1-MPC). tax multiplier smaller -MPC/(1-MPC)
phillips curve short run tradeoff inflation vs unemployment, long run vertical
stagflation 1970s oil shock = SRAS left
quiz 2 covers elasticity to surplus only, 20 mcq 40 min
