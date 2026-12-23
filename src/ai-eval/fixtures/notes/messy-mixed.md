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
