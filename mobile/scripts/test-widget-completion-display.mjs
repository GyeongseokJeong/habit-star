import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Compile and execute the actual production helper using the JDK compiler.
// No Android framework, launcher, or native UI is simulated as device QA.
const dir=mkdtempSync(join(tmpdir(),"byeolharu-widget-order-"));
try {
  const helper=readFileSync(new URL("../native/widgets/ByeolharuWidgetCompletionDisplay.java.template",import.meta.url),"utf8")
    .replaceAll("__PACKAGE__","widgetorder");
  writeFileSync(join(dir,"ByeolharuWidgetCompletionDisplay.java"),helper);
  writeFileSync(join(dir,"ByeolharuWidgetPreview.java"),readFileSync(new URL("../native/widgets/ByeolharuWidgetPreview.java.template",import.meta.url),"utf8")
    .replaceAll("__PACKAGE__","widgetorder"));
  writeFileSync(join(dir,"Vectors.java"),`package widgetorder;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import static widgetorder.ByeolharuWidgetCompletionDisplay.Mode.*;

public final class Vectors {
  static int checks=0;
  static void check(boolean condition,String message) {
    checks++;
    if(!condition)throw new AssertionError(message);
  }
  static final class Row {
    final String key, group, title;
    final boolean done;
    Row(String key,String group,String title,boolean done) {
      this.key=key;this.group=group;this.title=title;this.done=done;
    }
  }
  static List<Row> view(List<Row> rows,ByeolharuWidgetCompletionDisplay.Mode mode) {
    return ByeolharuWidgetCompletionDisplay.apply(rows,mode,row->row.done);
  }
  static String keys(List<Row> rows) {
    return rows.stream().map(row->row.key).collect(Collectors.joining(","));
  }
  public static void main(String[] args) {
    check(ByeolharuWidgetCompletionDisplay.resolve(null,false,false)==BOTTOM,"new widget");
    check(ByeolharuWidgetCompletionDisplay.resolve(null,true,false)==KEEP,"existing visible");
    check(ByeolharuWidgetCompletionDisplay.resolve(null,true,true)==HIDE,"existing hidden");
    check(ByeolharuWidgetCompletionDisplay.resolve("unknown",false,false)==BOTTOM,"unknown new");
    check(ByeolharuWidgetCompletionDisplay.resolve("unknown",true,false)==KEEP,"unknown existing");
    check(ByeolharuWidgetCompletionDisplay.resolve("unknown",true,true)==HIDE,"unknown legacy hide");
    for(var mode:ByeolharuWidgetCompletionDisplay.Mode.values()) {
      check(ByeolharuWidgetCompletionDisplay.resolve(mode.value,true,true)==mode,"stored mode wins");
      check(ByeolharuWidgetCompletionDisplay.resolve(mode.value,false,false)==mode,"restored draft wins");
    }
    Row flexible=new Row("x","anytime","reading",false);
    Row fixed=new Row("z","night","reading",false);
    for(String tab:List.of("all","morning","day","night")) {
      List<Row> filtered=ByeolharuWidgetCompletionDisplay.forPeriod(List.of(flexible,fixed),tab,row->row.group);
      check(keys(filtered).equals(tab.equals("all") || tab.equals("night") ? "z,x" : "x"),"period ordering");
      check(filtered.get(filtered.size()-1)==flexible,"same command across tabs");
    }
    check(view(ByeolharuWidgetCompletionDisplay.forPeriod(List.of(new Row("x","anytime","r",true)),"day",r->r.group),HIDE).isEmpty(),"completed flexible row hidden");
    // Identical titles are intentionally irrelevant to click identity.
    Row a=new Row("a","morning","same title",true);
    Row b=new Row("b","night","same title",false);
    Row c=new Row("c","morning","same title",true);
    Row d=new Row("d","night","same title",false);
    Row e=new Row("e","night","same title",true);
    List<Row> source=new ArrayList<>(List.of(a,b,c,d,e));
    check(keys(view(source,KEEP)).equals("a,b,c,d,e"),"KEEP");
    List<Row> bottom=view(source,BOTTOM);
    check(keys(bottom).equals("b,d,a,c,e"),"stable unfinished/finished groups");
    check(bottom.get(0)==b&&bottom.get(2)==a&&bottom.get(4)==e,"same row objects");
    check(keys(view(source,HIDE)).equals("b,d"),"HIDE preserves unfinished order");
    check(keys(source).equals("a,b,c,d,e"),"source unchanged, independent instances");
    bottom.clear();
    check(source.size()==5,"output list not shared");
    List<Row> night=source.stream().filter(row->row.group.equals("night")).collect(Collectors.toList());
    check(keys(view(night,BOTTOM)).equals("b,d,e"),"time filter then order");
    check(night.stream().filter(row->row.done).count()==1&&night.size()==3,"unfiltered completion count");
    // New authoritative projections after confirmed save/undo.
    Row completedB=new Row("b-new","night","same title",true);
    List<Row> committed=List.of(a,completedB,c,d,e);
    check(keys(view(committed,BOTTOM)).equals("d,a,b-new,c,e"),"completion goes down");
    check(!keys(view(committed,BOTTOM)).contains("b,")&&view(committed,BOTTOM).get(2)==completedB,"old handle not reused");
    Row undoneC=new Row("c-new","morning","same title",false);
    List<Row> undone=List.of(a,completedB,undoneC,d,e);
    check(keys(view(undone,BOTTOM)).equals("c-new,d,a,b-new,e"),"undo goes up in source order");
    check(keys(view(undone,HIDE)).equals("c-new,d"),"undo visible when hidden");
    // Empty, all completed, all incomplete, repeated reordering and preview.
    for(var mode:ByeolharuWidgetCompletionDisplay.Mode.values()) {
      check(view(List.of(),mode).isEmpty(),"empty "+mode);
      check(keys(view(List.of(b,d),mode)).equals("b,d"),"all undone "+mode);
    }
    check(view(List.of(a,c,e),HIDE).isEmpty(),"all completed hidden");
    check(keys(view(List.of(a,c,e),BOTTOM)).equals("a,c,e"),"all completed stable");
    check(keys(view(view(source,BOTTOM),BOTTOM)).equals("b,d,a,c,e"),"idempotent partition");
    List<Integer> samples=List.of(0,1,2);
    check(ByeolharuWidgetCompletionDisplay.apply(samples,KEEP,i->i==0).equals(List.of(0,1,2)),"preview keep");
    check(ByeolharuWidgetCompletionDisplay.apply(samples,BOTTOM,i->i==0).equals(List.of(1,2,0)),"preview bottom");
    check(ByeolharuWidgetCompletionDisplay.apply(samples,HIDE,i->i==0).equals(List.of(1,2)),"preview hide");
    // Exercise actual production examples for each settings filter.
    for(String group:List.of("morning","day","night","all")) {
      var preview=ByeolharuWidgetPreview.forGroup(group);
      var keep=preview.visible(KEEP);
      check(keep.size()==4&&keep.get(0).completed&&!keep.get(1).completed&&keep.get(2).completed&&!keep.get(3).completed,"interleaved samples "+group);
      check(preview.visible(BOTTOM).equals(List.of(keep.get(1),keep.get(3),keep.get(0),keep.get(2))),"visible bottom "+group);
      check(preview.visible(HIDE).equals(List.of(keep.get(1),keep.get(3))),"visible hide "+group);
      check(preview.progress().equals("2/4"),"progress unaffected "+group);
      check(preview.visible(KEEP).equals(keep),"samples unchanged "+group);
      for(var row:keep)check(!row.icon.isEmpty()&&!row.title.isEmpty(),"sample icon/title "+group);
    }
    check(!ByeolharuWidgetPreview.forGroup("morning").visible(KEEP).get(0).title.equals(ByeolharuWidgetPreview.forGroup("night").visible(KEEP).get(0).title),"time filter changes samples");
    System.out.println("PASS: "+checks+" widget completion and preview Java assertions");
  }
}
`);
  execFileSync("java",["-m","jdk.compiler/com.sun.tools.javac.Main","-encoding","UTF-8","-d",dir,join(dir,"ByeolharuWidgetCompletionDisplay.java"),join(dir,"ByeolharuWidgetPreview.java"),join(dir,"Vectors.java")],{stdio:"inherit"});
  execFileSync("java",["-cp",dir,"widgetorder.Vectors"],{stdio:"inherit"});
} finally {
  rmSync(dir,{recursive:true,force:true});
}
